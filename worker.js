import { DurableObject } from "cloudflare:workers";
import { timingSafeEqual } from "node:crypto";

function json(data, status = 200) {
  return Response.json(data, {status, headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
function check(ok, message = "Solicitud inválida") {
  if (!ok) throw Error(message);
}
function identifier(name) {
  check(typeof name === "string" && name.length > 0 && name.length <= 128);
  return '"' + name.replaceAll('"', '""') + '"';
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    if (req.method !== "POST" || req.headers.get("origin") !== url.origin ||
        req.headers.get("content-type") !== "application/json") return json({error:"Origen no válido"},403);
    const token = req.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{48})$/)?.[1] || "";
    if (!env.LAB_KEY || !/^[a-f0-9]{48}$/.test(token) ||
        !timingSafeEqual(Buffer.from(token),Buffer.from(env.LAB_KEY))) {
      const limit = await env.LIMIT.limit({key:req.headers.get("CF-Connecting-IP") || "unknown"});
      return json({error:"Revisa la clave privada."},limit.success ? 401 : 429);
    }
    if (Number(req.headers.get("content-length") || Infinity)>100000)
      return json({error:"Reduce la consulta."},413);
    return env.DATA.getByName("personal").fetch(req);
  }
};

export class Lab extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.sql = ctx.storage.sql;
    if (!ctx.storage.kv.get("initialized")) ctx.storage.transactionSync(()=>{
      this.sql.exec(`CREATE TABLE JON_PEDIDOS(PEDIDO_ID INTEGER PRIMARY KEY,NOMBRE TEXT,FECHA TEXT,TOTAL REAL,ESTADO TEXT);
        INSERT INTO JON_PEDIDOS VALUES(101,'Taller Norte','2026-01-10',120,'PAGADO'),(102,'Café Central','2026-02-01',80,'BORRADOR');
        CREATE VIEW JON_PEDIDOS_PUBLICOS AS SELECT * FROM JON_PEDIDOS;
        CREATE TABLE JON_AUDITORIA(PEDIDO INTEGER, ANTES REAL, DESPUES REAL);
        CREATE TRIGGER JON_AUDITAR_PEDIDO AFTER UPDATE OF TOTAL ON JON_PEDIDOS
        BEGIN INSERT INTO JON_AUDITORIA VALUES(OLD.PEDIDO_ID,OLD.TOTAL,NEW.TOTAL); END;`);
      ctx.storage.kv.put("initialized",true);
    });
  }
  async fetch(req) {
    try {
      const body=await req.json();
      const route=new URL(req.url).pathname.slice(5);
      return this.ctx.storage.transactionSync(()=>json(this.run(route,body)));
    } catch(e) { return json({error:e.message.slice(0,350)},400); }
  }
  read(cursor) {
    const fields=cursor.columnNames, rows=[];
    let size=0;
    for (const row of cursor.raw()) {
      check(!row.some(v=>v instanceof ArrayBuffer),"Usa hex() para datos binarios.");
      size+=JSON.stringify(row).length;
      check(size<1500000,"Reduce el tamaño del resultado.");
      if(rows.length<201) rows.push(row);
      else break;
    }
    return { fields, rows:rows.slice(0,200), more:rows.length>200, affected:cursor.rowsWritten };
  }
  run(route,b) {
    const exec=(sql,...args)=>this.sql.exec(sql,...args);
    if(route==="catalog") return {
      tables:exec("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' ORDER BY name LIMIT 200").toArray().map(r=>r.name),
      triggers:exec("SELECT name,tbl_name FROM sqlite_schema WHERE type='trigger' ORDER BY name LIMIT 200").toArray().map(r=>[r.name,r.tbl_name,"ENABLED","SQLite"])
    };
    if(route==="source") return exec("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?",b.name).one();
    if(route==="sql"){
      check(typeof b.sql==="string" && b.sql.trim());
      const sql=b.sql.trim().replace(/;\s*$/,"");
      if(b.confirm!==true) check(/^select\b/i.test(sql) && !sql.includes(";"),"Confirma los cambios o ejecuta una sola consulta.");
      const result=this.read(exec(sql));
      if(b.confirm) this.ctx.storage.kv.put("revision",crypto.randomUUID());
      return result;
    }
    const table=identifier(b.table);
    const revision=this.ctx.storage.kv.get("revision") || "initial";
    if(route==="table"){
      const data=this.read(exec("SELECT rowid AS _id, ? AS _rev, * FROM "+table+" LIMIT 201",revision));
      const types=Object.fromEntries(exec("PRAGMA table_info("+table+")").toArray().map(c=>[c.name,/INT|REAL|NUM|DEC|FLOAT|DOUBLE/i.test(c.type)?"NUMBER":"VARCHAR2"]));
      return {...data,types};
    }
    check(route==="row" && b.confirm===true && b.scn===revision,"Actualiza la tabla antes de editar.");
    const cursor=b.remove ? exec("DELETE FROM "+table+" WHERE rowid=?",b.rid)
      : exec("UPDATE "+table+" SET "+identifier(b.column)+"=? WHERE rowid=?",b.value===""?null:b.value,b.rid);
    check(cursor.rowsWritten>0,"Fila inexistente");
    this.ctx.storage.kv.put("revision",crypto.randomUUID());
    return {ok:true};
  }
}
