import { app, BrowserWindow, ipcMain, utilityProcess, safeStorage } from "electron";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
const here = path.dirname(fileURLToPath(import.meta.url));

const PROVIDERS = ["openai", "anthropic", "google", "groq", "ollama"] as const;
type Provider = typeof PROVIDERS[number];

const KEYS_FILE = path.join(app.getPath("userData"), "api-keys.json");
const CONVERSATIONS_DIR = path.join(app.getPath("userData"), "conversations");
const SETTINGS_FILE = path.join(app.getPath("userData"), "settings.json");

function ensureConversationsDir(): void {
  if (!fs.existsSync(CONVERSATIONS_DIR)) {
    fs.mkdirSync(CONVERSATIONS_DIR, { recursive: true });
  }
}

function validateSessionId(sessionId: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(sessionId);
}

function getConversationPath(sessionId: string): string {
  if (!validateSessionId(sessionId)) throw new Error("Invalid session ID");
  return path.join(CONVERSATIONS_DIR, `${sessionId}.json`);
}

function validateTitle(title: string): boolean {
  return typeof title === "string" && title.trim().length > 0 && title.trim().length <= 200;
}

function validateProvider(provider: string): provider is Provider {
  return PROVIDERS.includes(provider as Provider);
}

function loadKeys(): Record<string, string> {
  try {
    if (fs.existsSync(KEYS_FILE)) {
      return JSON.parse(fs.readFileSync(KEYS_FILE, "utf-8"));
    }
  } catch {}
  return {};
}

function saveKeys(keys: Record<string, string>): void {
  fs.writeFileSync(KEYS_FILE, JSON.stringify(keys, null, 2));
}

async function setApiKey(provider: Provider, key: string): Promise<void> {
  if (!validateProvider(provider)) throw new Error("Invalid provider");
  if (typeof key !== "string" || key.length === 0) throw new Error("Key must be non-empty string");
  if (key.length > 4096) throw new Error("Key too long");
  let encrypted: Buffer;
  try {
    encrypted = safeStorage.encryptString(key);
  } catch {
    throw new Error("Encryption unavailable");
  }
  const keys = loadKeys();
  keys[provider] = encrypted.toString("base64");
  saveKeys(keys);
}

async function deleteApiKey(provider: Provider): Promise<void> {
  if (!validateProvider(provider)) throw new Error("Invalid provider");
  const keys = loadKeys();
  delete keys[provider];
  saveKeys(keys);
}

function getEnvKeyName(provider: Provider): string {
  const envMap: Record<Provider, string> = {
    openai: "OPENAI_API_KEY",
    anthropic: "ANTHROPIC_API_KEY",
    google: "GOOGLE_API_KEY",
    groq: "GROQ_API_KEY",
    ollama: "OLLAMA_API_KEY",
  };
  return envMap[provider];
}

async function getApiKeyForRuntime(provider: Provider): Promise<string | undefined> {
  if (!validateProvider(provider)) return undefined;
  const envKey = getEnvKeyName(provider);
  if (process.env[envKey]) return process.env[envKey];
  try {
    const keys = loadKeys();
    const encryptedBase64 = keys[provider];
    if (encryptedBase64) {
      const encrypted = Buffer.from(encryptedBase64, "base64");
      return safeStorage.decryptString(encrypted);
    }
  } catch {
    // Key not found or decryption failed
  }
  return undefined;
}

function loadSettings(): { provider: Provider; model: string } {
  const defaults = { provider: "openai" as Provider, model: "" };
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf-8"));
      const provider = data.provider && validateProvider(data.provider) ? data.provider : defaults.provider;
      const model = typeof data.model === "string" ? data.model : "";
      return { provider, model };
    }
  } catch {}
  return defaults;
}

function saveSettings(settings: { provider: Provider; model: string }): void {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1400, height: 900, backgroundColor: "#030817",
    webPreferences: { preload: path.join(here, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());

  let currentSettings = loadSettings();

  async function getRuntimeArgs() {
    const provider = currentSettings.provider;
    const model = currentSettings.model;
    const apiKey = await getApiKeyForRuntime(provider);
    return { provider, model, apiKey };
  }

  let runtimeProcess: ReturnType<typeof utilityProcess.fork> | null = null;
  let isRestarting = false;

  const startRuntime = async () => {
    const { provider, model, apiKey } = await getRuntimeArgs();
    const args = [
      path.join(app.getPath("userData"), "sessions"),
      provider,
      model,
      apiKey || "",
    ];
    const p = utilityProcess.fork(path.join(here, "runtime.js"), args, { env: { ...process.env } });
    p.on("message", (m) => { if (!win.isDestroyed()) win.webContents.send("event", m); });
    p.on("exit", () => {
      if (win.isDestroyed()) return;
      if (!isRestarting) {
        win.webContents.send("event", { type: "run-failed", error: "Runtime stopped; restarting." });
        win.webContents.send("event", { type: "idle" });
        win.webContents.send("event", { type: "runtime-status", status: "connecting" });
        setTimeout(() => { startRuntime(); }, 2000);
      }
    });
    return p;
  };

  runtimeProcess = await startRuntime();

  async function getRuntime() {
    return runtimeProcess!;
  }

  async function restartRuntime() {
    isRestarting = true;
    if (runtimeProcess) {
      runtimeProcess.kill();
      runtimeProcess = null;
    }
    isRestarting = false;
    runtimeProcess = await startRuntime();
  }

  ipcMain.handle("settings:get-api-key", async (_e, provider: unknown) => {
    if (typeof provider !== "string" || !validateProvider(provider)) return { success: false, error: "Invalid provider" };
    const key = await getApiKeyForRuntime(provider);
    return { success: true, hasKey: !!key };
  });

  ipcMain.handle("settings:set-api-key", async (_e, provider: unknown, key: unknown) => {
    if (typeof provider !== "string" || !validateProvider(provider)) return { success: false, error: "Invalid provider" };
    if (typeof key !== "string") return { success: false, error: "Key must be a string" };
    try {
      await setApiKey(provider, key);
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Failed to save key" };
    }
  });

  ipcMain.handle("settings:delete-api-key", async (_e, provider: unknown) => {
    if (typeof provider !== "string" || !validateProvider(provider)) return { success: false, error: "Invalid provider" };
    try {
      await deleteApiKey(provider);
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Failed to delete key" };
    }
  });

  ipcMain.handle("settings:get-config", async () => {
    const config: Record<string, { hasKey: boolean }> = {};
    for (const provider of PROVIDERS) {
      const key = await getApiKeyForRuntime(provider);
      config[provider] = { hasKey: !!key };
    }
    return { success: true, config };
  });

  ipcMain.handle("settings:update", async (_e, settings: unknown) => {
    if (typeof settings !== "object" || settings === null) return { success: false, error: "Invalid settings" };
    const { provider, model } = settings as { provider?: string; model?: string };
    if (provider !== undefined && validateProvider(provider)) currentSettings.provider = provider;
    if (model !== undefined && typeof model === "string") currentSettings.model = model;
    saveSettings(currentSettings);
    await restartRuntime();
    return { success: true };
  });

  ipcMain.handle("settings:get", async () => {
    return { success: true, settings: currentSettings };
  });

  ipcMain.handle("conversations:list", async () => {
    ensureConversationsDir();
    try {
      const files = fs.readdirSync(CONVERSATIONS_DIR);
      const conversations = files
        .filter((f) => f.endsWith(".json"))
        .map((f) => {
          const sessionId = f.slice(0, -5);
          if (!validateSessionId(sessionId)) return null;
          const filePath = path.join(CONVERSATIONS_DIR, f);
          const content = fs.readFileSync(filePath, "utf-8");
          const data = JSON.parse(content);
          return {
            id: data.id || sessionId,
            title: data.title || "Untitled",
            createdAt: data.createdAt || 0,
            updatedAt: data.updatedAt || 0,
            messageCount: data.messages?.length || 0,
          };
        })
        .filter((c): c is NonNullable<typeof c> => c !== null)
        .sort((a, b) => b.updatedAt - a.updatedAt);
      return { success: true, conversations };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Failed to list conversations" };
    }
  });

  ipcMain.handle("conversations:create", async (_e, title: unknown) => {
    ensureConversationsDir();
    const titleStr = typeof title === "string" ? title : "";
    if (!validateTitle(titleStr)) return { success: false, error: "Invalid title" };
    const sessionId = randomUUID();
    const now = Date.now();
    const conversation = {
      id: sessionId,
      title: titleStr.trim(),
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    try {
      fs.writeFileSync(getConversationPath(sessionId), JSON.stringify(conversation, null, 2));
      return { success: true, conversation: { ...conversation, messageCount: 0 } };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Failed to create conversation" };
    }
  });

  ipcMain.handle("conversations:get", async (_e, sessionId: unknown) => {
    if (typeof sessionId !== "string" || !validateSessionId(sessionId)) {
      return { success: false, error: "Invalid session ID" };
    }
    try {
      const filePath = getConversationPath(sessionId);
      if (!fs.existsSync(filePath)) {
        return { success: false, error: "Conversation not found" };
      }
      const content = fs.readFileSync(filePath, "utf-8");
      const data = JSON.parse(content);
      return { success: true, conversation: data };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Failed to load conversation" };
    }
  });

  ipcMain.handle("conversations:update", async (_e, sessionId: unknown, updates: unknown) => {
    if (typeof sessionId !== "string" || !validateSessionId(sessionId)) {
      return { success: false, error: "Invalid session ID" };
    }
    if (typeof updates !== "object" || updates === null) {
      return { success: false, error: "Invalid updates" };
    }
    const { title } = updates as { title?: string };
    if (title !== undefined && !validateTitle(title)) {
      return { success: false, error: "Invalid title" };
    }
    try {
      const filePath = getConversationPath(sessionId);
      if (!fs.existsSync(filePath)) {
        return { success: false, error: "Conversation not found" };
      }
      const content = fs.readFileSync(filePath, "utf-8");
      const data = JSON.parse(content);
      if (title !== undefined) data.title = title.trim();
      data.updatedAt = Date.now();
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
      return { success: true, conversation: data };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Failed to update conversation" };
    }
  });

  ipcMain.handle("conversations:delete", async (_e, sessionId: unknown) => {
    if (typeof sessionId !== "string" || !validateSessionId(sessionId)) {
      return { success: false, error: "Invalid session ID" };
    }
    try {
      const filePath = getConversationPath(sessionId);
      if (!fs.existsSync(filePath)) {
        return { success: false, error: "Conversation not found" };
      }
      fs.unlinkSync(filePath);
      const sessionsDir = path.join(app.getPath("userData"), "sessions", sessionId);
      if (fs.existsSync(sessionsDir)) {
        fs.rmSync(sessionsDir, { recursive: true, force: true });
      }
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Failed to delete conversation" };
    }
  });

  ipcMain.handle("ask", async (_e, payload: unknown) => {
    if (typeof payload !== "object" || payload === null) return { success: false };
    const { text, conversationId } = payload as { text: string; conversationId?: string };
    if (typeof text !== "string" || !text.trim() || text.length > 8000) return { success: false };

    let targetConversationId = conversationId;
    if (!targetConversationId) {
      // Create a new conversation on first message
      const sessionId = randomUUID();
      const now = Date.now();
      const conversation = {
        id: sessionId,
        title: text.slice(0, 50) || "New conversation",
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      fs.writeFileSync(getConversationPath(sessionId), JSON.stringify(conversation, null, 2));
      targetConversationId = sessionId;
    } else if (!validateSessionId(targetConversationId)) {
      return { success: false };
    }

    const rt = await getRuntime();
    rt.postMessage({ type: "ask", text, conversationId: targetConversationId });
    return { success: true };
  });

  ipcMain.handle("stop", async () => {
    const rt = await getRuntime();
    rt.postMessage({ type: "stop" });
    return { success: true };
  });

  win.loadFile(path.join(here, "../dist/index.html"));
});
app.on("window-all-closed", () => app.quit());