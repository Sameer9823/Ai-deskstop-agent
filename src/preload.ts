import { contextBridge, ipcRenderer } from "electron";

type Event =
  | { type: "text-delta"; textDelta: string }
  | { type: "tool-started"; toolName: string; toolCallId: string }
  | { type: "tool-completed"; toolName: string; toolCallId: string; isError: boolean; result?: unknown }
  | { type: "run-failed"; error: string }
  | { type: "idle" }
  | { type: "system-metrics"; metrics: { cpuPercent: number; ramUsedGB: number; ramTotalGB: number; networkUpKBps: number; networkDownKBps: number } }
  | { type: "runtime-status"; status: "connected" | "connecting" | "disconnected" | "error" };

contextBridge.exposeInMainWorld("jarvis", {
  ask: (text: string) => ipcRenderer.send("ask", text),
  stop: () => ipcRenderer.send("stop"),
  onEvent: (cb: (e: Event) => void) => {
    const f = (_: unknown, e: Event) => cb(e);
    ipcRenderer.on("event", f);
    return () => { ipcRenderer.removeListener("event", f); };
  },
});