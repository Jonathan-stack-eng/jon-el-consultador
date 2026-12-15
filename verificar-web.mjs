import { chromium } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";
const session = fs.readFileSync(".web-url", "utf8").trim();
assert.match(session, /^http:\/\/127\.0\.0\.1:3417\/#\w{64}$/);
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1250, height: 860 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(session);
await page.waitForSelector("tbody tr", { timeout: 8000 });

page.setDefaultTimeout(5000);
page.on("dialog", (dialog) => dialog.accept());
const table = "UI" + Date.now();
const trigger = "T_" + table;
const click = (text) => page.getByText(text, { exact: true }).first().click();
const editor = page.locator("textarea");
async function execute(sql) {
  if (sql) await editor.fill(sql);
  await page.locator("button.run").click();
  await click("Ejecutar y guardar");
  await page.locator(".grid p, [role=alert]").first().waitFor();
  if (await page.locator("[role=alert]").count())
    throw Error(await page.locator("[role=alert]").innerText());
}
let created = false;
try {
  await page.getByPlaceholder("Filtrar filas visibles").fill("Marta");
  assert.equal(await page.locator("tbody tr").count(), 2);
  await page.getByTitle("Crear Tabla").click();
  await execute(
    "CREATE TABLE " + table + " (id NUMBER PRIMARY KEY,nombre VARCHAR2(30))",
  );
  created = true;
  await page.getByTitle("Crear Trigger").click();
  await execute(
    "CREATE TRIGGER " +
      trigger +
      " BEFORE INSERT ON " +
      table +
      " FOR EACH ROW BEGIN :new.nombre:=upper(:new.nombre); END;",
  );
  await execute("insert into " + table + " values(1,'hola')");
  await click(table);
  await page.getByText("HOLA", { exact: true }).waitFor();
  await page.getByTitle("Editar valor").last().click();
  await page.locator("dialog input").fill("O'Connor");
  await click("Guardar cambio");
  await page.getByText("O'Connor", { exact: true }).waitFor();
  await page.getByTitle("Eliminar fila").click();
  await click("Cancelar");
  await page.getByTitle("Eliminar fila").click();
  await page.locator("dialog .danger").click();
  await page.getByText("Sin registros.").waitFor();
  await click(trigger);
  const details = page.locator("details").filter({ hasText: trigger });
  await details.getByText("Editar código").click();
  await page.waitForFunction(() =>
    document.querySelector("textarea")?.value.includes("CREATE OR REPLACE"),
  );
  await execute();
  await details.getByText("Cambiar estado").click();
  await execute();
  await details.getByText(/DISABLED/).waitFor();
  await details.getByText("Eliminar trigger").click();
  await execute();
  await click(table);
  await click("Añadir columna");
  await execute();
  await click(table);
  await click("Eliminar tabla");
  await execute("DROP TABLE " + table + " PURGE");
  created = false;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.waitForSelector("tbody tr");
  await click("Explorar");
  await page.getByPlaceholder("Buscar tablas o triggers").fill("AUDITAR");
  await page
    .locator("summary")
    .filter({ hasText: "JON_AUDITAR_PEDIDO" })
    .waitFor();
  await click("Cerrar");
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Operaciones de tabla, trigger, filas, filtros y móvil correctas",
  );
} finally {
  if (created)
    await fetch(session.split("#")[0] + "api/sql", {
      method: "POST",
      headers: { Authorization: "Bearer " + session.split("#")[1] },
      body: JSON.stringify({
        sql: "DROP TABLE " + table + " PURGE",
        confirm: true,
      }),
    });
  await browser.close();
}
