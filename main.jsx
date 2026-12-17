import React, { useState, useEffect, useMemo } from "react";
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

const sqlite = import.meta.env.MODE === "sqlite";
if (!sqlite && location.hash) {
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
  if (sqlite && (r.status === 401 || r.status === 429)) {
    delete sessionStorage.token;
    window.dispatchEvent(new Event("locked"));
  }
  const data = await r
    .json()
    .catch(() => ({ error: "Respuesta inesperada del servidor." }));
  if (!r.ok || data.error) throw Error(data.error);
  return data;
}
const example = `SELECT pedido_id, nombre, fecha, total, estado
FROM jon_pedidos_publicos
ORDER BY pedido_id;`;
const templates = {
  Tabla: sqlite ? "CREATE TABLE mi_tabla (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL);" :
    "CREATE TABLE mi_tabla (\n  id NUMBER PRIMARY KEY,\n  nombre VARCHAR2(120) NOT NULL\n);",
  Trigger: sqlite ? "CREATE TRIGGER nuevo_trigger AFTER INSERT ON mi_tabla BEGIN UPDATE mi_tabla SET nombre=TRIM(NEW.nombre) WHERE id=NEW.id; END;" : `CREATE TRIGGER nuevo_trigger
BEFORE INSERT OR UPDATE ON mi_tabla
FOR EACH ROW
BEGIN
  :NEW.nombre := TRIM(:NEW.nombre);
END;`,
};
function App() {
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [search, setSearch] = useState("");
  const matches = (name) =>
    name.toLowerCase().includes(search.toLowerCase().trim());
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
      setConnected(true);
    } catch (e) {
      if (e instanceof TypeError) setConnected(false);
      setError(
        e instanceof TypeError
          ? (sqlite ? "Revisa tu conexión y vuelve a intentar." : "Se perdió la conexión. Abre Web.cmd y actualiza el catálogo.")
          : e.message,
      );
    } finally {
      setDuration(Math.round(performance.now() - start));
      setBusy(false);
    }
  }
  async function catalogRefresh() {
    setCatalog(await api("catalog"));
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
    if (
      sql !== example &&
      sql !== text &&
      !confirm("¿Reemplazar el contenido del editor?")
    )
      return;
    setTable("");
    setError("");
    show(null);
    setMenu(false);
    setSql(text);
  }
  function open(name) {
    work(async () => {
      const data = await api("table", { table: name });
      setMenu(false);
      setTable(name);
      show(data);
    });
  }
  function execute(text, approved = false) {
    if (!text.trim()) {
      setError("Escribe una consulta antes de ejecutar.");
      return;
    }
    const confirmWrite = !/^\s*select\b/i.test(text);
    if (confirmWrite && !approved) {
      setDialog({
        title: "Ejecutar en JON_LAB",
        detail: text,
        action: "Ejecutar y guardar",
        submit: () => execute(text, true),
      });
      return;
    }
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
    const current = row[index];
    const initial =
      type === "DATE" && current
        ? current.slice(0, 19).replace("T", " ")
        : (current ?? "");
    const detail = result.fields
      .slice(2)
      .map((field, i) => field + " = " + (row[i + 2] ?? "NULL"))
      .join("\n");
    setDialog({
      title: remove ? "Eliminar fila de " + table : "Editar " + column,
      detail,
      action: remove ? "Eliminar fila" : "Guardar cambio",
      remove,
      field: remove
        ? null
        : column +
          " · " +
          (type === "DATE" ? "AAAA-MM-DD HH:MM:SS" : type) +
          " · Vacío = NULL",
      initial,
      submit: (value) => {
        if (!remove && value === initial) return;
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
      },
    });
  }
  const offset = table ? 2 : 0;
  const rows = useMemo(() => {
    if (!result) return [];
    if (!filter) return result.rows;
    const term = filter.toLowerCase();
    return result.rows.filter(row =>
      row.some((value, i) => i >= offset && String(value).toLowerCase().includes(term)),
    );
  }, [result, offset, filter]);
  return (
    <div className="shell">
      {dialog && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => setDialog(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const value = new FormData(e.currentTarget).get("value");
              setDialog(null);
              dialog.submit(value);
            }}
          >
            <h3>{dialog.title}</h3>
            <pre>{dialog.detail}</pre>
            {dialog.field && (
              <label>
                {dialog.field}
                <input autoFocus name="value" defaultValue={dialog.initial} />
              </label>
            )}
            <div className="bar">
              <button type="button" onClick={() => setDialog(null)}>
                Cancelar
              </button>
              <button className={dialog.remove ? "danger" : "run"}>
                {dialog.action}
              </button>
            </div>
          </form>
        </dialog>
      )}
      <aside className={menu ? "expanded" : ""}>
        <h2>
          <Database /> Brújula SQL
          <button
            className="toggle"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? "Cerrar" : "Explorar"}
            <ChevronDown />
          </button>
        </h2>
        <button
          className={!table ? "active" : ""}
          disabled={busy}
          onClick={() => {
            setMenu(false);
            if (table) editor(sql);
          }}
        >
          <Terminal /> Editor SQL
        </button>
        <label className="find">
          <Search />
          <input
            aria-label="Buscar objetos"
            placeholder="Buscar tablas o triggers"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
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
              ? catalog.tables.filter(matches).map((t) => (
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
              : catalog.triggers
                  .filter(([name]) => matches(name))
                  .map(([name, target, status, valid]) => (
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
                      {!sqlite && <button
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
                      </button>}
                      <button
                        onClick={() => editor("DROP TRIGGER " + name + ";")}
                      >
                        Eliminar trigger
                      </button>
                    </details>
                  ))}
          </section>
        ))}
        <footer>
          <svg viewBox="0 0 220 116" aria-hidden="true">
            <g stroke="#4cdcc1" strokeWidth="1.3" fill="none">
              <path
                strokeDasharray="4 4"
                d="M16 88 105 38 202 92M42 55 110 96 179 56"
              />
              {[0, 1, 2].map((i) => (
                <g
                  key={i}
                  transform={
                    "translate(" + [80, 18, 144][i] + " " + [8, 56, 56][i] + ")"
                  }
                >
                  <path d="M0 11v30a29 10 0 0 0 58 0V11" fill="#1d4354" />
                  <ellipse cx="29" cy="11" rx="29" ry="10" fill="#286571" />
                  <path d="M0 25a29 10 0 0 0 58 0" />
                  <circle cx="45" cy="39" r="2" fill="#83efdb" />
                </g>
              ))}
            </g>
          </svg>
          Jonathan Cabrera
        </footer>
      </aside>
      <main>
        <header>
          <span className={connected ? "online" : ""}>●</span> JON_LAB <i>/</i>{" "}
          {sqlite ? "SQLite" : "FREEPDB1"}
          {sqlite && <button onClick={()=>{delete sessionStorage.token;location.reload()}}>Salir</button>}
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
                        (sqlite ? " ADD COLUMN nueva_columna TEXT;" : " ADD (nueva_columna VARCHAR2(100));"),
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
              <div className="code">
                <pre aria-hidden="true">
                  {sql
                    .split("\n")
                    .map((_, i) => i + 1)
                    .join("\n")}
                </pre>
                <textarea
                  wrap="off"
                  onScroll={(e) => {
                    e.target.previousSibling.scrollTop = e.target.scrollTop;
                  }}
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
            </div>
          )}
          {error && <pre role="alert">{error}</pre>}
          <div className="bar">
            <h3>Resultados</h3>
            {result?.fields.length > 0 && (
              <span className="count">{rows.length}</span>
            )}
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
                              disabled={
                                busy ||
                                (table === "JON_PEDIDOS" &&
                                  row[result.fields.indexOf("ESTADO")] !==
                                    "BORRADOR")
                              }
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
              {result.fields.length > 0 && !rows.length && (
                <p>
                  {filter
                    ? "Ninguna fila coincide con el filtro."
                    : "Sin registros."}
                </p>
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
function Access() {
  const [open,setOpen]=useState(Boolean(sessionStorage.token))
  const [error,setError]=useState("")
  useEffect(()=>{
    const lock=()=>{setOpen(false);setError("Revisa tu clave e inténtalo de nuevo.")}
    window.addEventListener("locked",lock)
    return ()=>window.removeEventListener("locked",lock)
  },[])
  if(open) return <App />
  return <form className="access" onSubmit={e=>{
    e.preventDefault()
    sessionStorage.token=e.target.elements.key.value.trim()
    setOpen(true)
  }}>
    <strong>BRÚJULA SQL</strong><h1>Laboratorio SQLite</h1>
    <p>La base de práctica está en Cloudflare. Tus datos de Oracle siguen en tu PC.</p>
    <label>Clave privada<input name="key" type="password" required autoComplete="current-password" /></label>
    <p role="alert">{error}</p><button className="run">Entrar</button>
  </form>
}
createRoot(document.getElementById("root")).render(sqlite ? <Access/> : <App />);
