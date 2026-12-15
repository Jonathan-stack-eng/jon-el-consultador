import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Database,
  Table2,
  Zap,
  Plus,
  Play,
  Terminal,
  RefreshCw,
  Search,
  Pencil,
  Trash2,
  ChevronDown,
  Code2,
} from "lucide-react";
import "./style.css";

if (location.hash) {
  sessionStorage.token = location.hash.slice(1);
  history.replaceState(null, "", "/");
}
async function api(route, body = {}) {
  const r = await fetch("/api/" + route, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + sessionStorage.token,
    },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
const example = `SELECT pedido_id, nombre, fecha, total, estado
FROM jon_pedidos_publicos
ORDER BY pedido_id;`;
const templates = {
  Tabla:
    "CREATE TABLE mi_tabla (\n  id NUMBER PRIMARY KEY,\n  nombre VARCHAR2(120) NOT NULL\n);",
  Trigger: `CREATE OR REPLACE TRIGGER mi_trigger
BEFORE INSERT OR UPDATE ON mi_tabla
FOR EACH ROW
BEGIN
  :NEW.nombre := TRIM(:NEW.nombre);
END;`,
};
function App() {
  const [catalog, setCatalog] = useState({ tables: [], triggers: [] });
  const [sql, setSql] = useState(example);
  const [table, setTable] = useState("");
  const [result, setResult] = useState(null);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [duration, setDuration] = useState(0);
  const [connected, setConnected] = useState(false);
  async function work(fn) {
    if (busy) return;
    setBusy(true);
    setError("");
    const start = performance.now();
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setDuration(Math.round(performance.now() - start));
      setBusy(false);
    }
  }
  async function catalogRefresh() {
    setCatalog(await api("catalog"));
    setConnected(true);
  }
  function show(data) {
    setResult(data);
    setFilter("");
  }
  useEffect(() => {
    work(async () => {
      await catalogRefresh();
      show(await api("sql", { sql: example }));
    });
  }, []);
  function editor(text) {
    setTable("");
    setError("");
    show(null);
    setSql(text);
  }
  function open(name) {
    work(async () => {
      const data = await api("table", { table: name });
      setTable(name);
      show(data);
    });
  }
  function execute(text) {
    const confirmWrite = !/^\s*select\b/i.test(text);
    if (
      confirmWrite &&
      !confirm(
        "Esta sentencia puede modificar JON_LAB. Los cambios se guardarán al ejecutar.\n\n" +
          text,
      )
    )
      return;
    work(async () => {
      setTable("");
      show(null);
      const data = await api("sql", { sql: text, confirm: confirmWrite });
      show(data);
      if (data.errors?.length)
        setError(data.errors.map((x) => x.join(" · ")).join("\n"));
      if (confirmWrite) await catalogRefresh();
    });
  }
  function change(row, index) {
    const remove = index == null;
    const column = result.fields[index];
    const type = result.types[column];
    let value;
    if (!remove) {
      const current = row[index];
      const initial =
        type === "DATE" && current
          ? current.slice(0, 19).replace("T", " ")
          : (current ?? "");
      value = prompt(
        column +
          " · " +
          (type === "DATE" ? "AAAA-MM-DD HH:MM:SS" : type) +
          " · Vacío = NULL",
        initial,
      );
      if (value === null || value === initial) return;
    }
    const detail = result.fields
      .slice(2)
      .map((field, i) => field + " = " + (row[i + 2] ?? "NULL"))
      .join("\n");
    if (
      !confirm(
        (remove
          ? "Eliminar esta fila de " + table
          : "Guardar " + column + " = " + (value || "NULL")) +
          "?\n\n" +
          detail,
      )
    )
      return;
    work(async () => {
      await api("row", {
        table,
        column,
        type,
        value,
        remove,
        rid: row[0],
        scn: row[1],
        confirm: true,
      });
      show(null);
      show(await api("table", { table }));
    });
  }
  const offset = table ? 2 : 0;
  const rows =
    result?.rows.filter((r) =>
      r
        .slice(offset)
        .some((v) => String(v).toLowerCase().includes(filter.toLowerCase())),
    ) || [];
  return (
    <div className="shell">
      <aside>
        <h2>
          <Database /> Jon el Consultador
        </h2>
        <button className={!table ? "active" : ""} onClick={() => editor(sql)}>
          <Terminal /> Editor SQL
        </button>
        {Object.entries(templates).map(([kind, template]) => (
          <section key={kind}>
            <div className="group">
              <ChevronDown />
              {kind}s
              <button title={"Crear " + kind} onClick={() => editor(template)}>
                <Plus />
              </button>
            </div>
            {kind === "Tabla"
              ? catalog.tables.map((t) => (
                  <button
                    disabled={busy}
                    key={t}
                    className={table === t ? "active" : ""}
                    onClick={() => open(t)}
                  >
                    <Table2 />
                    {t}
                  </button>
                ))
              : catalog.triggers.map(([name, target, status, valid]) => (
                  <details key={name}>
                    <summary>
                      <Zap />
                      {name}
                    </summary>
                    <small>
                      {target} · {status} · {valid}
                    </small>
                    <button
                      onClick={() =>
                        work(async () =>
                          editor((await api("source", { name })).sql),
                        )
                      }
                    >
                      Editar código
                    </button>
                    <button
                      onClick={() =>
                        editor(
                          "ALTER TRIGGER " +
                            name +
                            " " +
                            (status === "ENABLED" ? "DISABLE" : "ENABLE") +
                            ";",
                        )
                      }
                    >
                      Cambiar estado
                    </button>
                    <button
                      onClick={() => editor("DROP TRIGGER " + name + ";")}
                    >
                      Eliminar trigger
                    </button>
                  </details>
                ))}
          </section>
        ))}
        <footer>Jonathan Cabrera</footer>
      </aside>
      <main>
        <header>
          <span className={connected ? "online" : ""}>●</span> JON_LAB <i>/</i>{" "}
          FREEPDB1
          <button
            title="Actualizar catálogo"
            disabled={busy}
            onClick={() => work(catalogRefresh)}
          >
            <RefreshCw />
          </button>
        </header>
        <article>
          <div className="bar">
            <h1>{table || "Editor SQL"}</h1>
            {table ? (
              <>
                <button
                  onClick={() =>
                    editor(
                      "ALTER TABLE " +
                        table +
                        " ADD (nueva_columna VARCHAR2(100));",
                    )
                  }
                >
                  Añadir columna
                </button>
                <button onClick={() => editor("DROP TABLE " + table + ";")}>
                  Eliminar tabla
                </button>
                <button
                  className="run"
                  disabled={busy}
                  onClick={() => open(table)}
                >
                  <RefreshCw />
                  Recargar
                </button>
              </>
            ) : (
              <button
                className="run"
                disabled={busy}
                onClick={() => execute(sql)}
              >
                <Play />
                Ejecutar
              </button>
            )}
          </div>
          {!table && (
            <div className="editor">
              <div>
                <Code2 /> Consulta.sql <small>Ctrl + Enter</small>
              </div>
              <textarea
                aria-label="SQL"
                spellCheck={false}
                value={sql}
                onChange={(e) => setSql(e.target.value)}
                onKeyDown={(e) => {
                  if (e.ctrlKey && e.key === "Enter") {
                    e.preventDefault();
                    execute(sql);
                  }
                }}
              />
            </div>
          )}
          {error && <pre role="alert">{error}</pre>}
          <div className="bar">
            <h3>Resultados</h3>
            <small>
              {busy ? "Ejecutando…" : result ? duration + " ms" : ""}
            </small>
            <label>
              <Search />
              <input
                placeholder="Filtrar filas visibles"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </label>
          </div>
          {result && (
            <div className="grid">
              {result.fields.length > 0 && (
                <table>
                  <thead>
                    <tr>
                      {result.fields.slice(offset).map((f, i) => (
                        <th key={i}>{f}</th>
                      ))}
                      {table && <th>Acciones</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, i) => (
                      <tr key={i}>
                        {row.slice(offset).map((v, k) => {
                          const canEdit =
                            table &&
                            [
                              "VARCHAR2",
                              "CHAR",
                              "NVARCHAR2",
                              "NUMBER",
                              "DATE",
                            ].includes(result.types[result.fields[k + offset]]);
                          const text =
                            v === null
                              ? "NULL"
                              : String(v)
                                  .replace(/T(\d\d:\d\d:\d\d)\.000Z$/, " $1")
                                  .replace(/ 00:00:00$/, "");
                          return (
                            <td key={k}>
                              <span
                                className={
                                  ["PAGADO", "CANCELADO", "BORRADOR"].includes(
                                    text,
                                  )
                                    ? text
                                    : ""
                                }
                              >
                                {text}
                              </span>
                              {canEdit && (
                                <button
                                  disabled={busy}
                                  title="Editar valor"
                                  onClick={() => change(row, k + offset)}
                                >
                                  <Pencil />
                                </button>
                              )}
                            </td>
                          );
                        })}
                        {table && (
                          <td>
                            <button
                              title="Eliminar fila"
                              disabled={busy}
                              onClick={() => change(row)}
                            >
                              <Trash2 />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p>
                {result.fields.length
                  ? rows.length +
                    " filas" +
                    (result.more
                      ? " · Límite de 200 filas, ajusta la consulta"
                      : "")
                  : result.errors?.length
                    ? "Revisa los errores de compilación"
                    : result.affected != null
                      ? result.affected + " filas afectadas"
                      : "Sentencia ejecutada"}
              </p>
            </div>
          )}
        </article>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
