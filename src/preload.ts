import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("jarvis", {
  ask: (text: string) => ipcRenderer.send("ask", text),
  stop: () => ipcRenderer.send("stop"),
  onEvent: (cb: (e: unknown) => void) => {
    const f = (_: unknown, e: unknown) => cb(e);
    ipcRenderer.on("event", f);
    return () => { ipcRenderer.removeListener("event", f); };
  },
});
