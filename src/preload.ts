import { contextBridge, ipcRenderer } from "electron";

type Event =
  | { type: "text-delta"; textDelta: string; conversationId?: string }
  | { type: "tool-started"; toolName: string; toolCallId: string; conversationId?: string }
  | { type: "tool-completed"; toolName: string; toolCallId: string; isError: boolean; result?: unknown; conversationId?: string }
  | { type: "run-failed"; error: string; conversationId?: string }
  | { type: "idle"; conversationId?: string }
  | { type: "system-metrics"; metrics: { cpuPercent: number; ramUsedGB: number; ramTotalGB: number }; conversationId?: string }
  | { type: "runtime-status"; status: "connected" | "connecting" | "disconnected" | "error"; conversationId?: string };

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

interface ConversationMetadata {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
}

interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: unknown[];
}

interface ListResult {
  success: boolean;
  conversations?: ConversationMetadata[];
  error?: string;
}

interface CreateResult {
  success: boolean;
  conversation?: ConversationMetadata;
  error?: string;
}

interface GetResult {
  success: boolean;
  conversation?: Conversation;
  error?: string;
}

interface UpdateResult {
  success: boolean;
  conversation?: Conversation;
  error?: string;
}

interface DeleteResult {
  success: boolean;
  error?: string;
}

contextBridge.exposeInMainWorld("jarvis", {
  ask: (text: string, conversationId?: string) => ipcRenderer.invoke("ask", { text, conversationId }) as Promise<{ success: boolean; conversationId?: string }>,
  stop: () => ipcRenderer.invoke("stop"),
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
    update: (settings: { provider?: string; model?: string; allowedFolders?: string[]; wakeWordEnabled?: boolean }) => ipcRenderer.invoke("settings:update", settings) as Promise<ApiKeyResult>,
    get: () => ipcRenderer.invoke("settings:get") as Promise<{ success: boolean; settings: { provider: Provider; model: string; allowedFolders: string[]; wakeWordEnabled: boolean } }>,
    getAutomation: () => ipcRenderer.invoke("settings:get-automation") as Promise<{ success: boolean; disabled: boolean }>,
    setAutomation: (disabled: boolean) => ipcRenderer.invoke("settings:set-automation", disabled) as Promise<{ success: boolean }>,
    allowedFolders: () => ipcRenderer.invoke("settings:get") as Promise<{ success: boolean; settings: { provider: Provider; model: string; allowedFolders: string[]; wakeWordEnabled: boolean } }>,
    addAllowedFolder: () => ipcRenderer.invoke("settings:add-allowed-folder") as Promise<{ success: boolean; canceled?: boolean; folder?: string; error?: string }>,
    removeAllowedFolder: (folder: string) => ipcRenderer.invoke("settings:remove-allowed-folder", folder) as Promise<{ success: boolean; error?: string }>,
    getWakeWord: () => ipcRenderer.invoke("settings:get-wake-word") as Promise<{ success: boolean; enabled: boolean }>,
    setWakeWord: (enabled: boolean) => ipcRenderer.invoke("settings:set-wake-word", enabled) as Promise<{ success: boolean; error?: string }>,
  },
  voice: {
    transcribe: (audioBase64: string, filename?: string) => ipcRenderer.invoke("voice:transcribe", audioBase64, filename),
    speak: (text: string) => ipcRenderer.invoke("voice:speak", text),
  },
  realtime: {
    getClientSecret: (model?: string) => ipcRenderer.invoke("realtime:get-client-secret", model) as Promise<{ success: boolean; clientSecret?: string; expiresAt?: number; error?: string }>,
  },
  approval: {
    respond: (id: string, decision: "allow" | "deny" | "always") => ipcRenderer.invoke("approval:respond", id, decision),
  },
  conversations: {
    list: () => ipcRenderer.invoke("conversations:list") as Promise<any>,
    create: (title: string) => ipcRenderer.invoke("conversations:create", title) as Promise<CreateResult>,
    get: (sessionId: string) => ipcRenderer.invoke("conversations:get", sessionId) as Promise<GetResult>,
    update: (sessionId: string, updates: { title?: string }) => ipcRenderer.invoke("conversations:update", sessionId, updates) as Promise<UpdateResult>,
    delete: (sessionId: string) => ipcRenderer.invoke("conversations:delete", sessionId) as Promise<DeleteResult>,
  },
});