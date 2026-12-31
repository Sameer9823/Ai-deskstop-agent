"use strict";
var import_electron = require("electron");
import_electron.contextBridge.exposeInMainWorld("jarvis", {
  ask: (text) => import_electron.ipcRenderer.send("ask", text),
  stop: () => import_electron.ipcRenderer.send("stop"),
  onEvent: (cb) => {
    const f = (_, e) => cb(e);
    import_electron.ipcRenderer.on("event", f);
    return () => {
      import_electron.ipcRenderer.removeListener("event", f);
    };
  }
});
