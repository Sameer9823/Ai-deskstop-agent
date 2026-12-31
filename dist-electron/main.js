// src/main.ts
import { app, BrowserWindow, ipcMain, utilityProcess } from "electron";
import { fileURLToPath } from "node:url";
import path from "node:path";
var here = path.dirname(fileURLToPath(import.meta.url));
app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    backgroundColor: "#030817",
    webPreferences: { preload: path.join(here, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  const start = () => {
    const p = utilityProcess.fork(path.join(here, "runtime.js"), [path.join(app.getPath("userData"), "sessions")], { env: { ...process.env } });
    p.on("message", (m) => {
      if (!win.isDestroyed()) win.webContents.send("event", m);
    });
    p.on("exit", () => {
      if (win.isDestroyed()) return;
      win.webContents.send("event", { type: "run-failed", error: "Runtime stopped; restarting." });
      win.webContents.send("event", { type: "idle" });
      win.webContents.send("event", { type: "runtime-status", status: "connecting" });
      setTimeout(() => {
        runtime = start();
      }, 2e3);
    });
    return p;
  };
  let runtime = start();
  ipcMain.on("ask", (_e, text) => {
    if (typeof text === "string" && text.trim() && text.length <= 8e3) runtime.postMessage({ type: "ask", text });
  });
  ipcMain.on("stop", () => runtime.postMessage({ type: "stop" }));
  win.loadFile(path.join(here, "../dist/index.html"));
});
app.on("window-all-closed", () => app.quit());
