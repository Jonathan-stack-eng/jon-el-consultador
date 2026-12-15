import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";

async function openSession() {
  const url = (await readFile(".web-url", "utf8").catch(() => "")).trim();
  if (!/^http:\/\/127\.0\.0\.1:3417\/#\w{64}$/.test(url)) return false;
  const response = await fetch("http://127.0.0.1:3417/api/catalog", {
    method: "POST",
    headers: { Authorization: "Bearer " + url.split("#")[1] },
    body: "{}",
    redirect: "error",
  }).catch(() => null);
  if (!response?.ok) return false;
  spawn("explorer.exe", [url], { detached: true, stdio: "ignore" }).unref();
  return true;
}

if (!(await openSession())) {
  const server = spawn(process.execPath, ["--env-file=.env", "api.js"], {
    stdio: "inherit",
  });
  for (let n = 0; n < 30 && server.exitCode === null; n++) {
    await wait(500);
    if (await openSession()) break;
  }
  if (server.exitCode !== null) process.exitCode = 1;
}
