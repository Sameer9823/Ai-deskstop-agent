import { contextBridge, ipcRenderer } from "electron";

type Event =
  | { type: "text-delta"; textDelta: string }
  | { type: "tool-started"; toolName: string; toolCallId: string }
  | { type: "tool-completed"; toolName: string; toolCallId: string; isError: boolean; result?: unknown }
  | { type: "run-failed"; error: string }
  | { type: "idle" }
  | { type: "system-metrics"; metrics: { cpuPercent: number; ramUsedGB: number; ramTotalGB: number; networkUpKBps: number; networkDownKBps: number } }
  | { type: "runtime-status"; status: "connected" | "connecting" | "disconnected" | "error" };

type Provider = "openai" | "anthropic" | "google" | "groq" | "ollama";

interface ApiKeyResult {
  success: boolean;
  hasKey?: boolean;
  error?: string;
}

interface ConfigResult {
  success: boolean;
  config?: Record<Provider, { hasKey: boolean }>;
  error?: string;
}

contextBridge.exposeInMainWorld("jarvis", {
  ask: (text: string) => ipcRenderer.send("ask", text),
  stop: () => ipcRenderer.send("stop"),
  onEvent: (cb: (e: Event) => void) => {
    const f = (_: unknown, e: Event) => cb(e);
    ipcRenderer.on("event", f);
    return () => { ipcRenderer.removeListener("event", f); };
  },
  settings: {
    getApiKey: (provider: Provider) => ipcRenderer.invoke("settings:get-api-key", provider) as Promise<ApiKeyResult>,
    setApiKey: (provider: Provider, key: string) => ipcRenderer.invoke("settings:set-api-key", provider, key) as Promise<ApiKeyResult>,
    deleteApiKey: (provider: Provider) => ipcRenderer.invoke("settings:delete-api-key", provider) as Promise<ApiKeyResult>,
    getConfig: () => ipcRenderer.invoke("settings:get-config") as Promise<ConfigResult>,
  },
});