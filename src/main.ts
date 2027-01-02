import { app, BrowserWindow, ipcMain, utilityProcess, safeStorage } from "electron";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { checkAutomationEnabled, isDestructive } from "./shared/permissions";
import { runPowerShell } from "./shared/windowPowerShell";
import { listWindows, switchWindow } from "./shared/windowTools";
const here = __dirname;

const PROVIDERS = ["openai", "anthropic", "google", "groq", "ollama"] as const;
type Provider = typeof PROVIDERS[number];

let KEYS_FILE: string;
let CONVERSATIONS_DIR: string;
let SETTINGS_FILE: string;
let AUDIT_FILE: string;
let AUTOMATION_FILE: string;

function initPaths() {
  KEYS_FILE = path.join(app.getPath("userData"), "api-keys.json");
  CONVERSATIONS_DIR = path.join(app.getPath("userData"), "conversations");
  SETTINGS_FILE = path.join(app.getPath("userData"), "settings.json");
  AUDIT_FILE = path.join(app.getPath("userData"), "audit.jsonl");
  AUTOMATION_FILE = path.join(app.getPath("userData"), "automation.json");
}

function loadAutomationDisabled(): boolean {
  try {
    if (fs.existsSync(AUTOMATION_FILE)) return JSON.parse(fs.readFileSync(AUTOMATION_FILE, "utf-8")).disabled === true;
  } catch {}
  return false;
}

function saveAutomationDisabled(disabled: boolean): void {
  try {
    fs.writeFileSync(AUTOMATION_FILE, JSON.stringify({ disabled }));
  } catch {}
}

let automationDisabled = loadAutomationDisabled();
let lastWindowHandles: Set<string> = new Set();

import { ApprovalStore } from "./shared/approvalStore";

const pendingApprovals = new ApprovalStore();

// "Always allow" choices. Terminal and delete tools are never remembered.
const ALWAYS_FILE = path.join(app.getPath("userData"), "always-allow.json");
const canRemember = (tool: string) => !/terminal|powershell|delete/.test(tool);
// Opt-in: start with JARVIS_FULL_ACCESS=1 to skip prompts for everything not destructive.
const FULL_ACCESS = process.env.JARVIS_FULL_ACCESS === "1";
let alwaysAllowed = new Set<string>();
try { alwaysAllowed = new Set(JSON.parse(fs.readFileSync(ALWAYS_FILE, "utf-8"))); } catch {}

function saveAlwaysAllowed(): void {
  try { fs.writeFileSync(ALWAYS_FILE, JSON.stringify([...alwaysAllowed])); } catch {}
}

function recordAudit(id: string | undefined, tool: string, args: unknown, decision: string, result: string): void {
  appendAudit(id, tool, args, decision, result);
}

function appendAudit(id: string | undefined, tool: string, args: unknown, decision: string, result: string): void {
  try {
    fs.appendFileSync(AUDIT_FILE, JSON.stringify({ time: Date.now(), id, tool, args: JSON.stringify(args), decision, result }) + "\n");
  } catch {}
}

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
  // Saved key takes priority over environment variable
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
  const envKey = getEnvKeyName(provider);
  if (process.env[envKey]) return process.env[envKey];
  return undefined;
}

function loadSettings(): { provider: Provider; model: string; allowedFolders: string[]; wakeWordEnabled: boolean } {
  const defaults = { provider: "openai" as Provider, model: "", allowedFolders: [] as string[], wakeWordEnabled: false };
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf-8"));
      const provider = data.provider && validateProvider(data.provider) ? data.provider : defaults.provider;
      const model = typeof data.model === "string" ? data.model : "";
      const allowedFolders = Array.isArray(data.allowedFolders)
        ? data.allowedFolders.filter((f: unknown) => typeof f === "string")
        : [];
      const wakeWordEnabled = typeof data.wakeWordEnabled === "boolean" ? data.wakeWordEnabled : false;
      return { provider, model, allowedFolders, wakeWordEnabled };
    }
  } catch {}
  // Fallback to environment variables
  const envProvider = process.env.JARVIS_PROVIDER;
  const envModel = process.env.JARVIS_MODEL;
  if (envProvider && validateProvider(envProvider)) {
    return { provider: envProvider, model: envModel || "", allowedFolders: [], wakeWordEnabled: false };
  }
  return defaults;
}

function saveSettings(settings: { provider: Provider; model: string; allowedFolders: string[]; wakeWordEnabled: boolean }): void {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

app.whenReady().then(async () => {
  initPaths();
  const win = new BrowserWindow({ width: 1400, height: 900, backgroundColor: "#030817",
    webPreferences: { preload: path.join(here, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    const url = details?.requestingUrl || "";
    const isAppPage = url.startsWith("file://") && url.includes("index.html");
    if (permission === "media" && isAppPage) callback(true);
    else callback(false);
  });

  let currentSettings = loadSettings();

  async function getRuntimeArgs() {
    const provider = currentSettings.provider;
    const model = currentSettings.model;
    return { provider, model };
  }

  let runtimeProcess: ReturnType<typeof utilityProcess.fork> | null = null;
  let runtimeToken = 0;
  let restartQueue: (() => void)[] = [];
  let isRestarting = false;

  const startRuntime = async (token: number) => {
    const { provider, model } = await getRuntimeArgs();
    const args = [
      path.join(app.getPath("userData"), "sessions"),
      provider,
      model,
      "", // apiKey will be sent via postMessage
    ];
    const p = utilityProcess.fork(path.join(here, "runtime.js"), args, { env: getCleanEnv() });
    p.on("message", async (m) => {
      if (!win.isDestroyed()) win.webContents.send("event", m);
      if (m && typeof m === "object" && m.type === "window-request" && m.id && m.action) {
        try {
          let data: Record<string, unknown>;
          if (m.action === "list_windows") {
            const runner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
            const res = await listWindows(runner);
            lastWindowHandles = new Set(res.windows.map((w) => String(w.id)));
            data = res;
          } else if (m.action === "switch_window") {
            const handle = m.args?.handle;
            const runner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
            data = await switchWindow(handle, lastWindowHandles, runner);
          } else if (m.action === "capture_screenshot") {
            const { desktopCapturer } = await import("electron");
            const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1920, height: 1080 } });
            const src = sources[0];
            const img = src?.thumbnail;
            const width = img?.getSize().width ?? 0;
            const height = img?.getSize().height ?? 0;
            const base64 = img?.toPNG().toString("base64") ?? "";
            // keep in memory, show preview in UI
            if (!win.isDestroyed()) win.webContents.send("event", { type: "screenshot-preview", imageBase64: base64 });
            const { screenshotResult } = await import("./shared/windowTools");
            data = screenshotResult(width, height);
          } else if (m.action === "move_mouse") {
            const { moveMouse } = await import("./shared/windowTools");
            const runner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
            const { x, y } = m.args as { x: number; y: number };
            data = await moveMouse(runner, x, y);
          } else if (m.action === "click_mouse") {
            const { clickMouse } = await import("./shared/windowTools");
            const runner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
            const { button } = m.args as { button: "left" | "right" | "middle" };
            data = await clickMouse(runner, button ?? "left");
          } else if (m.action === "drag_mouse") {
            const { dragMouse } = await import("./shared/windowTools");
            const runner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
            const args = m.args as Record<string, unknown>;
            const toNum = (v: unknown) => (typeof v === "number" && !isNaN(v) ? v : 0);
            const startX = toNum(args.startX);
            const startY = toNum(args.startY);
            const endX = toNum(args.endX);
            const endY = toNum(args.endY);
            const durationMs = typeof args.durationMs === "number" && !isNaN(args.durationMs) ? args.durationMs : 500;
            data = await dragMouse(runner, startX, startY, endX, endY, durationMs);
          } else if (m.action === "type_text") {
            const { typeText } = await import("./shared/windowTools");
            const runner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
            const { text, window } = m.args as { text: string; window: string };
            data = await typeText(runner, text, window);
          } else if (m.action === "send_hotkey") {
            const { sendHotkey } = await import("./shared/windowTools");
            const runner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
            const { keys, delayMs, window } = m.args as { keys: number[]; delayMs?: number; window: string };
            data = await sendHotkey(runner, keys, delayMs ?? 50, window);
          } else if (m.action === "close_window") {
            const { closeWindow } = await import("./shared/windowTools");
            const runner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
            const { handle } = m.args as { handle: string | number };
            data = await closeWindow(runner, handle);
          } else if (m.action === "browser_open") {
            const { executeBrowserOpen } = await import("./shared/browserTools");
            const { url } = m.args as { url: string };
            data = await executeBrowserOpen(url);
          } else if (m.action === "browser_search") {
            const { executeBrowserSearch } = await import("./shared/browserTools");
            const { query, engine } = m.args as { query: string; engine: "google" | "duckduckgo" | "bing" };
            data = await executeBrowserSearch(query, engine ?? "bing");
          } else if (m.action === "browser_read") {
            const { executeBrowserRead } = await import("./shared/browserTools");
            const { selector } = m.args as { selector?: string };
            data = await executeBrowserRead(selector);
          } else if (m.action === "browser_click") {
            const { executeBrowserClick } = await import("./shared/browserTools");
            const { selector } = m.args as { selector: string };
            data = await executeBrowserClick(selector);
          } else if (m.action === "browser_type") {
            const { executeBrowserType } = await import("./shared/browserTools");
            const { selector, text } = m.args as { selector: string; text: string };
            data = await executeBrowserType(selector, text);
          } else if (m.action === "browser_close") {
            const { executeBrowserClose } = await import("./shared/browserTools");
            data = await executeBrowserClose();
          } else if (m.action === "browser_screenshot") {
            const { executeBrowserScreenshot } = await import("./shared/browserTools");
            const { fullPage } = m.args as { fullPage?: boolean };
            data = await executeBrowserScreenshot(fullPage ?? false);
          } else if (m.action === "browser_wait") {
            const { executeBrowserWait } = await import("./shared/browserTools");
            const { selector, timeoutMs } = m.args as { selector: string; timeoutMs?: number };
            data = await executeBrowserWait(selector, timeoutMs ?? 10000);
          } else {
            data = { success: false, error: `Unknown window action: ${m.action}` };
          }
          p.postMessage({ type: "window-response", id: m.id, ...data });
        } catch (err) {
          p.postMessage({ type: "window-response", id: m.id, success: false, error: err instanceof Error ? err.message : "Unknown error" });
        }
        return;
      }
      if (m && typeof m === "object" && m.type === "approval-request" && m.id && m.toolName) {
        if ((FULL_ACCESS && !isDestructive(String(m.toolName), m.args)) || (canRemember(String(m.toolName)) && alwaysAllowed.has(m.toolName))) {
          pendingApprovals.add(String(m.id), m.toolName, m.args);
          pendingApprovals.respond(String(m.id), "allow");
          recordAudit(m.id, m.toolName, m.args, "allow", FULL_ACCESS ? "full access" : "always allowed");
          p.postMessage({ type: "approval-response", id: m.id, decision: "allow" });
          return;
        }
        pendingApprovals.add(String(m.id), m.toolName, m.args);
        const isFileTool = ["list_folder", "search_files", "read_text_file"].includes(String(m.toolName));
        if (!isFileTool) recordAudit(m.id, m.toolName, m.args, "request", "awaiting user");
      }
      if (m && typeof m === "object" && m.type === "file-audit" && m.tool && m.decision) {
        appendAudit(m.id, m.tool, m.path ? { path: m.path } : m.args, m.decision, m.result ?? "");
        return;
      }
      if (m && typeof m === "object" && m.type === "approval-result" && m.id) {
        const pending = pendingApprovals.recordResult(String(m.id));
        if (pending) {
          const isFileTool = ["list_folder", "search_files", "read_text_file"].includes(pending.tool);
          if (!isFileTool) recordAudit(m.id, pending.tool, pending.args, "launched", m.success ? String(m.result) : String(m.result));
        }
      }
      if (m && typeof m === "object" && m.type === "approval-closed" && m.id) {
        const pending = pendingApprovals.get(String(m.id));
          if (pending) {
            if (pendingApprovals.finalize(String(m.id), m.decision as "allow" | "deny" | "timeout" | "cancelled")) {
              const isFileTool = ["list_folder", "search_files", "read_text_file"].includes(pending.tool);
              if ((m.decision === "timeout" || m.decision === "cancelled") && !isFileTool) {
                recordAudit(m.id, pending.tool, pending.args, m.decision, "closed");
              }
            }
          }
      }
      // Update conversation metadata on idle
      if (m && typeof m === "object" && m.type === "idle" && m.conversationId) {
        const sessionId = m.conversationId;
        if (validateSessionId(sessionId)) {
          try {
            const filePath = getConversationPath(sessionId);
            if (fs.existsSync(filePath)) {
              const content = fs.readFileSync(filePath, "utf-8");
              const data = JSON.parse(content);
              const sessionsDir = path.join(app.getPath("userData"), "sessions", sessionId);
              let messageCount = 0;
              if (fs.existsSync(sessionsDir)) {
                const { FileSessionStore } = await import("samai-sdk");
                const store = new FileSessionStore(sessionsDir);
                const sdkMessages = await store.getMessages(sessionId);
                messageCount = sdkMessages.length;
              }
              data.updatedAt = Date.now();
              data.messageCount = messageCount;
              fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
            }
          } catch {
            // Ignore errors updating metadata
          }
        }
      }
    });
    p.on("exit", () => {
      if (win.isDestroyed()) return;
      // Only auto-restart if this is still the current runtime
      if (runtimeProcess === p) {
        win.webContents.send("event", { type: "run-failed", error: "Runtime stopped; restarting." });
        win.webContents.send("event", { type: "idle" });
        win.webContents.send("event", { type: "runtime-status", status: "connecting" });
        setTimeout(() => { launchRuntime(); }, 2000);
      }
    });
    return p;
  };

  const launchRuntime = async () => {
    const p = await startRuntime(++runtimeToken);
    runtimeProcess = p;
    const { provider } = await getRuntimeArgs();
    const apiKey = await getApiKeyForRuntime(provider);
    if (apiKey) p.postMessage({ type: "set-api-key", apiKey });
    p.postMessage({ type: "set-automation", disabled: automationDisabled });
    p.postMessage({ type: "set-file-folders", folders: currentSettings.allowedFolders });
    if (!win.isDestroyed()) win.webContents.send("event", { type: "runtime-status", status: "connected" });
    return p;
  };

  function getCleanEnv(): NodeJS.ProcessEnv {
    const env = { ...process.env };
    // Remove all provider API keys from env
    for (const provider of PROVIDERS) {
      const envKey = getEnvKeyName(provider);
      delete env[envKey];
    }
    return env;
  }

await launchRuntime();

  async function getRuntime() {
    if (!runtimeProcess) {
      // Should not happen, but fallback
      runtimeProcess = await startRuntime(++runtimeToken);
    }
    return runtimeProcess;
  }

  async function restartRuntime() {
    return new Promise<void>((resolve) => {
      restartQueue.push(resolve);
      processQueue();
    });
  }

  async function processQueue() {
    if (isRestarting || restartQueue.length === 0) return;
    isRestarting = true;
    const resolve = restartQueue.shift()!;
    
    const oldToken = runtimeToken;
    if (runtimeProcess) {
      runtimeProcess.kill();
      runtimeProcess = null;
    }
    
    // Start new runtime with incremented token
    runtimeProcess = await launchRuntime();
    
    isRestarting = false;
    resolve();
    
    // Process next in queue
    if (restartQueue.length > 0) {
      processQueue();
    }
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

  ipcMain.handle("settings:set-automation", async (_e, disabled: unknown) => {
    if (typeof disabled !== "boolean") return { success: false };
    automationDisabled = disabled;
    saveAutomationDisabled(disabled);
    // Turning automation off also forgets every "Always allow".
    if (disabled) { alwaysAllowed.clear(); saveAlwaysAllowed(); }
    if (runtimeProcess) {
      runtimeProcess.postMessage({ type: "set-automation", disabled });
    }
    return { success: true };
  });

  ipcMain.handle("settings:get-automation", async () => ({ success: true, disabled: automationDisabled }));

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
    const { provider, model, allowedFolders, wakeWordEnabled } = settings as { provider?: string; model?: string; allowedFolders?: string[]; wakeWordEnabled?: boolean };
    if (provider !== undefined && validateProvider(provider)) currentSettings.provider = provider;
    if (model !== undefined && typeof model === "string") currentSettings.model = model;
    if (allowedFolders !== undefined && Array.isArray(allowedFolders)) {
      currentSettings.allowedFolders = allowedFolders.filter((f: unknown) => typeof f === "string");
    }
    if (wakeWordEnabled !== undefined && typeof wakeWordEnabled === "boolean") currentSettings.wakeWordEnabled = wakeWordEnabled;
    saveSettings(currentSettings);
    await restartRuntime();
    return { success: true };
  });

  ipcMain.handle("settings:get", async () => {
    return { success: true, settings: currentSettings };
  });

  ipcMain.handle("settings:get-wake-word", async () => {
    return { success: true, enabled: currentSettings.wakeWordEnabled };
  });

  ipcMain.handle("settings:set-wake-word", async (_e, enabled: unknown) => {
    if (typeof enabled !== "boolean") return { success: false, error: "Invalid value" };
    currentSettings.wakeWordEnabled = enabled;
    saveSettings(currentSettings);
    // Notify runtime to start/stop wake word listening
    if (runtimeProcess) {
      runtimeProcess.postMessage({ type: "set-wake-word", enabled });
    }
    return { success: true };
  });

  ipcMain.handle("settings:add-allowed-folder", async () => {
    const { dialog } = await import("electron");
    const result = await dialog.showOpenDialog({
      title: "Choose a folder to allow JARVIS to read",
      properties: ["openDirectory"],
    });
    if (result.canceled || result.filePaths.length === 0) return { success: false, canceled: true };
    const folder = path.resolve(result.filePaths[0]);
    if (!currentSettings.allowedFolders.includes(folder)) {
      currentSettings.allowedFolders.push(folder);
      saveSettings(currentSettings);
      if (runtimeProcess) runtimeProcess.postMessage({ type: "set-file-folders", folders: currentSettings.allowedFolders });
    }
    return { success: true, folder };
  });

  ipcMain.handle("settings:remove-allowed-folder", async (_e, folder: unknown) => {
    if (typeof folder !== "string") return { success: false, error: "Invalid folder" };
    currentSettings.allowedFolders = currentSettings.allowedFolders.filter((f) => f !== path.resolve(folder));
    saveSettings(currentSettings);
    if (runtimeProcess) runtimeProcess.postMessage({ type: "set-file-folders", folders: currentSettings.allowedFolders });
    return { success: true };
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

      // Load messages from SDK FileSessionStore
      const sessionsDir = path.join(app.getPath("userData"), "sessions", sessionId);
      let messages: unknown[] = [];
      if (fs.existsSync(sessionsDir)) {
        const { FileSessionStore } = await import("samai-sdk");
        const store = new FileSessionStore(sessionsDir);
        const session = await import("samai-sdk").then(m => m.createSession(sessionId, store, { maxMessages: 40 }));
        const sdkMessages = await store.getMessages(sessionId);
        messages = sdkMessages.map((m: unknown) => {
          const msg = m as { role: string; content: unknown; timestamp?: number };
          return {
            role: msg.role,
            content: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content),
            timestamp: msg.timestamp || Date.now(),
          };
        });
      }

      return { success: true, conversation: { ...data, messages } };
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

  ipcMain.handle("approval:respond", async (_e, id: unknown, decision: unknown) => {
    if (typeof id !== "string") return { success: false };
    if (decision === "always") {
      const tool = pendingApprovals.get(id)?.tool;
      if (tool && canRemember(tool)) { alwaysAllowed.add(tool); saveAlwaysAllowed(); }
      decision = "allow";
    }
    if (typeof decision !== "string" || (decision !== "allow" && decision !== "deny")) return { success: false };
    if (!pendingApprovals.respond(id, decision as "allow" | "deny")) {
      // Unknown/reused ID or second response: ignored
      return { success: false };
    }
    const pending = pendingApprovals.get(id)!;
    recordAudit(id, pending.tool, pending.args, decision, "done");
    const rt = runtimeProcess;
    if (!rt) return { success: false };
    rt.postMessage({ type: "approval-response", id, decision });
    return { success: true };
  });

  ipcMain.handle("ask", async (_e, payload: unknown) => {
    if (typeof payload !== "object" || payload === null) return { success: false, conversationId: undefined };
    const { text, conversationId } = payload as { text: string; conversationId?: string };
    if (typeof text !== "string" || !text.trim() || text.length > 8000) return { success: false, conversationId: undefined };

    let targetConversationId = conversationId;
    if (!targetConversationId) {
      // Create a new conversation on first message
      ensureConversationsDir();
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
      return { success: false, conversationId: undefined };
    }

    const rt = await getRuntime();
    rt.postMessage({ type: "ask", text, conversationId: targetConversationId });
    return { success: true, conversationId: targetConversationId };
  });

  ipcMain.handle("stop", async () => {
    const rt = await getRuntime();
    rt.postMessage({ type: "stop" });
    return { success: true };
  });

  ipcMain.handle("voice:transcribe", async (_e, audioBase64: unknown, filename: unknown) => {
    if (typeof audioBase64 !== "string") return { success: false, error: "Invalid audio" };
    if (audioBase64.length > 15_000_000) return { success: false, error: "Audio too large" };
    const fn = typeof filename === "string" ? filename : "audio.webm";
    const key = await getApiKeyForRuntime("openai");
    if (!key) return { success: false, error: "OpenAI API key not set" };
    try {
      const { transcribeAudio } = await import("samai-sdk");
      const buf = Buffer.from(audioBase64, "base64");
      const res = await transcribeAudio({ audio: buf, filename: fn, apiKey: key });
      return { success: true, text: res.text };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Transcription failed" };
    }
  });

  ipcMain.handle("voice:speak", async (_e, text: unknown) => {
    if (typeof text !== "string" || !text.trim() || text.length > 4000) return { success: false, error: "Invalid text" };
    const key = await getApiKeyForRuntime("openai");
    if (!key) return { success: false, error: "OpenAI API key not set" };
    try {
      const { generateSpeech } = await import("samai-sdk");
      const res = await generateSpeech({ input: text, apiKey: key });
      return { success: true, audioBase64: res.audio.toString("base64"), contentType: res.contentType };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Speech failed" };
    }
  });

  ipcMain.handle("realtime:get-client-secret", async (_e, model: unknown) => {
    const key = await getApiKeyForRuntime("openai");
    if (!key) return { success: false, error: "OpenAI API key not set" };
    const modelName = typeof model === "string" && model.trim() ? model : "gpt-realtime-2.1-mini";
    try {
      const response = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${key}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ session: { type: "realtime", model: modelName } })
      });
      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Failed to create client secret: ${response.status} ${errText}`);
      }
      const secret = await response.json();
      return { success: true, clientSecret: secret.value, expiresAt: secret.expires_at };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Failed to create client secret" };
    }
  });

  win.loadFile(path.join(here, "../dist/index.html"));
});
app.on("window-all-closed", () => app.quit());