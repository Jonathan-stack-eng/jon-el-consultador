import http from "node:http";
import { writeFile } from "node:fs/promises";
import { readFileSync, statSync, createReadStream, readdirSync } from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { randomBytes } from "node:crypto";
import oracle from "oracledb";

process.env.TZ = "UTC";
const host = "127.0.0.1:3417";
const key = randomBytes(32).toString("hex");
const db = await oracle.createPool({
  user: "JON_LAB",
  password: process.env.APP_USER_PASSWORD,
  connectString: "127.0.0.1:1521/FREEPDB1",
  poolMin: 0,
  poolMax: 4,
  queueMax: 12,
  queueTimeout: 8000,
});
function check(condition, message = "Parámetro incorrecto") {
  if (!condition) throw new Error(message);
}
function identifier(value) {
  check(
    typeof value === "string" && /^[A-Z][A-Z0-9_$#]{0,127}$/.test(value),
    "Identificador no admitido",
  );
  return '"' + value + '"';
}
async function query(c, sql, binds = {}, narrow = false) {
  const result = await c.execute(sql, binds, {
    maxRows: 201,
    fetchArraySize: narrow ? 201 : 50,
    prefetchRows: narrow ? 201 : 2,
    fetchTypeHandler: (m) => {
      if (
        [
          oracle.DB_TYPE_CLOB,
          oracle.DB_TYPE_BLOB,
          oracle.DB_TYPE_NCLOB,
          oracle.DB_TYPE_CURSOR,
          oracle.DB_TYPE_BFILE,
          oracle.DB_TYPE_OBJECT,
        ].includes(m.dbType)
      )
        throw Error(
          "Convierte los objetos y LOB a texto corto en la consulta.",
        );
      if (m.dbType === oracle.DB_TYPE_NUMBER) return { type: oracle.STRING };
    },
  });
  return {
    fields: result.metaData?.map((m) => m.name) || [],
    rows: result.rows?.slice(0, 200) || [],
    more: result.rows?.length > 200,
    affected: result.rowsAffected,
  };
}
async function run(c, path, body) {
  if (path === "/api/catalog") {
    const tables = await query(
      c,
      "select table_name from user_tables where nested='NO' order by 1",
    );
    const triggers = await query(
      c,
      `select t.trigger_name,t.table_name,t.status,o.status
      from user_triggers t join user_objects o on o.object_name=t.trigger_name
      and o.object_type='TRIGGER' order by 1`,
    );
    return { tables: tables.rows.flat(), triggers: triggers.rows };
  }
  if (path === "/api/sql") {
    check(typeof body.sql === "string" && body.sql.trim());
    let sql = body.sql
      .trim()
      .replace(/\n\s*\/$/, "")
      .trim();
    if (
      !/^(begin|declare|create\s+(or\s+replace\s+)?(trigger|procedure|function|package|type))\b/i.test(
        sql,
      )
    )
      sql = sql.replace(/;$/, "");
    let narrow = false;
    if (body.confirm !== true) {
      check(/^select\b/i.test(sql), "Confirma la sentencia.");
      const info = await c.getStatementInfo(sql);
      // Limitar la lectura anticipada a resultados numéricos estrechos.
      narrow = info.metaData?.length <= 8 &&
        info.metaData.every(column => column.dbType === oracle.DB_TYPE_NUMBER);
      check(info.statementType === oracle.STMT_TYPE_SELECT, "Confirma la sentencia.");
    }
    const result = await query(c, sql, {}, narrow);
    if (/^create/i.test(sql)) {
      const errors = await query(
        c,
        "select name,line,text from user_errors where attribute='ERROR' order by name,sequence",
      );
      result.errors = errors.rows;
    }
    return result;
  }
  if (path === "/api/source") {
    const source = await query(
      c,
      "select text from user_source where type='TRIGGER' and name=:name order by line",
      { name: body.name },
    );
    check(
      source.rows.length && !source.more,
      "Abre el código completo desde USER_SOURCE.",
    );
    return { sql: "CREATE OR REPLACE " + source.rows.flat().join("") };
  }
  const table = identifier(body.table);
  if (path === "/api/table") {
    const data = await query(
      c,
      "select t.rowid, t.ora_rowscn, t.* from " + table + " t",
    );
    const meta = await query(
      c,
      `select column_name,data_type from user_tab_cols
      where table_name=:name and hidden_column='NO' and virtual_column='NO' and identity_column='NO'`,
      { name: body.table },
    );
    return { ...data, types: Object.fromEntries(meta.rows) };
  }
  check(path === "/api/row" && body.confirm === true);
  const binds = { rid: body.rid, scn: body.scn };
  const where = " where rowid=:rid and ora_rowscn=:scn";
  const locked = await query(
    c,
    "select rowid from " + table + where + " for update nowait",
    binds,
  );
  check(locked.rows.length === 1, "La fila cambió. Recarga la tabla.");
  let result;
  if (body.remove && body.table === "JON_PEDIDOS") {
    const pedido = await query(
      c,
      "select pedido_id from jon_pedidos where rowid=:rid",
      { rid: body.rid },
    );
    await query(c, "begin jon_eliminar_borrador(:id); end;", {
      id: Number(pedido.rows[0][0]),
    });
    return { affected: 1 };
  }
  if (body.remove) {
    result = await query(c, "delete from " + table + " where rowid=:rid", {
      rid: body.rid,
    });
  } else {
    const col = identifier(body.column);
    const set =
      body.type === "DATE" ? "to_date(:val,'YYYY-MM-DD HH24:MI:SS')" : ":val";
    result = await query(
      c,
      "update " + table + " set " + col + "=" + set + " where rowid=:rid",
      { rid: body.rid, val: body.value || null },
    );
  }
  check(result.affected === 1, "No se modificó la fila.");
  return result;
}
const types = { html: "text/html", js: "text/javascript", css: "text/css" };
const staticFiles = new Map([["/", { filename: "dist/index.html", type: types.html }],
  ["/index.html", { filename: "dist/index.html", type: types.html }]]);
for (const entry of readdirSync("dist/assets", { withFileTypes: true })) {
  if (!entry.isFile() || !/^[\w-]+\.(js|css)$/.test(entry.name)) continue;
  const filename = join("dist", "assets", entry.name);
  staticFiles.set("/assets/" + entry.name, {
    filename,
    type: types[entry.name.split(".").pop()],
  });
}
// Mantener solo recursos públicos pequeños hasta el próximo reinicio.
const cached = new Map();
let remaining = 512 * 1024;
for (const { filename } of staticFiles.values()) {
  if (cached.has(filename)) continue;
  const stat = statSync(filename, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size > Math.min(remaining, 256 * 1024)) continue;
  const content = readFileSync(filename);
  cached.set(filename, content);
  remaining -= content.length;
}
// Solo metadatos del laboratorio. El SQL invalida la caché y los cambios externos
// se reflejan en un segundo como máximo tras finalizar la lectura.
let catalogRead, catalogSnapshot;
async function readCatalog() {
  const connection = await db.getConnection();
  try {
    connection.callTimeout = 20000;
    return JSON.stringify(await run(connection, "/api/catalog", {}));
  } finally {
    await connection.close();
  }
}
function catalog() {
  if (catalogSnapshot && performance.now() < catalogSnapshot.until)
    return catalogSnapshot.data;
  if (!catalogRead) {
    const current = readCatalog().then(data => {
      if (catalogRead === current)
        catalogSnapshot = { data, until: performance.now() + 1000 };
      return data;
    }).finally(() => {
      if (catalogRead === current) catalogRead = undefined;
    });
    catalogRead = current;
  }
  return catalogRead;
}

http
  .createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    );
    let c;
    try {
      check(req.headers.host === host);
      if (req.method === "GET") {
        const asset = staticFiles.get(req.url);
        if (!asset) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          return res.end("Recurso no encontrado.");
        }
        res.setHeader("Content-Type", asset.type + "; charset=utf-8");
        const content = cached.get(asset.filename);
        if (content) return res.end(content);
        await pipeline(createReadStream(asset.filename), res);
        return;
      }
      res.setHeader("Content-Type", "application/json");
      if (
        req.method !== "POST" ||
        req.headers.authorization !== "Bearer " + key ||
        (req.headers.origin && req.headers.origin !== "http://" + host)
      ) {
        res.statusCode = 403;
        return res.end(
          JSON.stringify({
            error: "Abre el enlace de la consola para iniciar sesión.",
          }),
        );
      }
      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        check(raw.length <= 100000);
      }
      const body = JSON.parse(raw);
      if (req.url === "/api/catalog") {
        const data = await catalog();
        check(data.length < 8000000, "Reduce el tamaño del resultado.");
        return res.end(data);
      }
      c = await db.getConnection();
      c.callTimeout = 20000;
      const result = JSON.stringify(await run(c, req.url, body));
      check(result.length < 8000000, "Reduce el tamaño del resultado.");
      // Las lecturas del catálogo y la vista de tabla no modifican datos.
      if (req.url === "/api/row" || req.url === "/api/sql") await c.commit();
      res.end(result);
    } catch (error) {
      if (res.destroyed || res.headersSent) return;
      if (error.code === "NJS-076" || error.code === "NJS-040") {
        res.writeHead(503, { "Retry-After": "2" });
        return res.end(JSON.stringify({ error: "La base de datos está ocupada. Reintenta." }));
      }
      res.statusCode = 400;
      res.end(JSON.stringify({ error: error.message.split("Help:")[0] }));
    } finally {
      // Solo las consultas fijas de metadatos pueden compartir la sesión.
      // Descartar siempre sesiones que ejecutaron SQL o accedieron a objetos del usuario.
      if (c) {
        if (req.url === "/api/sql") {
          catalogRead = undefined;
          catalogSnapshot = undefined;
        }
        const metadata = req.url === "/api/source";
        try {
          await c.close({ drop: !metadata || res.statusCode !== 200 });
        } catch (error) {
          console.error("No se pudo liberar la conexión de Oracle", error.code || error.name);
        }
      }
    }
  })
  .listen(3417, "127.0.0.1", async () => {
    await writeFile(".web-url", "http://" + host + "/#" + key);
    console.log("Servidor disponible. Abre Web.cmd para entrar.");
  });
