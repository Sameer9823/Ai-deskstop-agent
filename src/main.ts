import { app, BrowserWindow, ipcMain, utilityProcess, safeStorage } from "electron";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
const here = path.dirname(fileURLToPath(import.meta.url));

const PROVIDERS = ["openai", "anthropic", "google", "groq", "ollama"] as const;
type Provider = typeof PROVIDERS[number];

const KEYS_FILE = path.join(app.getPath("userData"), "api-keys.json");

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
  const encrypted = safeStorage.encryptString(key);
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

app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 1400, height: 900, backgroundColor: "#030817",
    webPreferences: { preload: path.join(here, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());

  const start = () => {
    const p = utilityProcess.fork(path.join(here, "runtime.js"), [path.join(app.getPath("userData"), "sessions")], { env: { ...process.env } });
    p.on("message", (m) => { if (!win.isDestroyed()) win.webContents.send("event", m); });
    p.on("exit", () => {
      if (win.isDestroyed()) return;
      win.webContents.send("event", { type: "run-failed", error: "Runtime stopped; restarting." });
      win.webContents.send("event", { type: "idle" });
      win.webContents.send("event", { type: "runtime-status", status: "connecting" });
      setTimeout(() => { runtime = start(); }, 2000);
    });
    return p;
  };
  let runtime = start();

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

  ipcMain.on("ask", (_e, text: unknown) => {
    if (typeof text === "string" && text.trim() && text.length <= 8000) runtime.postMessage({ type: "ask", text });
  });
  ipcMain.on("stop", () => runtime.postMessage({ type: "stop" }));
  win.loadFile(path.join(here, "../dist/index.html"));
});
app.on("window-all-closed", () => app.quit());