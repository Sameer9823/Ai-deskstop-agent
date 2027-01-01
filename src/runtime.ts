// Runs in an Electron utilityProcess: holds API keys and the SamAI agent.
import os from "node:os";
import { spawn } from "node:child_process";
import { z } from "zod";
import {
  createClient,
  createSession,
  defineAgent,
  defineTool,
  FileSessionStore,
  runAgentStream,
  openai,
  anthropic,
  google,
  groq,
  ollama,
} from "samai-sdk";
import { runOpenApp } from "./shared/openApp";
import { ApprovalManager } from "./shared/approvals";
import { defaultFs, gateTool, listFolder, readTextFile, searchFiles } from "./shared/fileTools";

let allowedFolders: string[] = [];
let fileReadInRun = false;

const providers = { openai, anthropic, google, groq, ollama };
const sessionsDir = process.argv[2];
const providerName = process.argv[3] as keyof typeof providers;
const model = process.argv[4];
let apiKey = process.argv[5] || undefined;
const port = process.parentPort;

const approvalManager = new ApprovalManager((msg) => port?.postMessage(msg));

let executeApprovalId: string | null = null;

const pendingWindowRequests = new Map<string, (res: any) => void>();
let windowReqSeq = 0;

function callMainWindow(action: string, args: unknown): Promise<any> {
  return new Promise((resolve) => {
    const id = String(++windowReqSeq);
    pendingWindowRequests.set(id, resolve);
    port?.postMessage({ type: "window-request", id, action, args });
    setTimeout(() => {
      if (pendingWindowRequests.delete(id)) resolve({ success: false, error: "Window request timed out" });
    }, 15000);
  });
}

const systemInfo = defineTool({
  name: "get_system_info",
  description: "Read this computer's RAM, CPU core count and uptime.",
  parameters: z.object({}),
  timeoutMs: 5000,
  execute: async () => ({
    totalGB: os.totalmem() / 2 ** 30,
    freeGB: os.freemem() / 2 ** 30,
    cpus: os.cpus().length,
    uptimeSeconds: os.uptime(),
  }),
});

const ALLOWED_APPS = new Set(["notepad", "calculator"]);
let automationDisabled = false;

const openApplication = defineTool({
  name: "open_application",
  description: "Open one of the allowed applications: notepad or calculator.",
  parameters: z.object({
    app: z.enum(["notepad", "calculator"]),
  }),
  requiresApproval: true,
  execute: async ({ app }: { app: string }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const result = await runOpenApp(app, true, !automationDisabled, ((exe: string, args: string[], opts: any) => spawn(exe, args, opts)) as any);
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: result.success, result: result.success ? result.result : result.error });
    executeApprovalId = null;
    return result;
  },
});

const listWindows = defineTool({
  name: "list_windows",
  description: "List visible application windows (title, handle). Read-only; no approval needed.",
  parameters: z.object({}),
  execute: async () => {
    return await callMainWindow("list_windows", {});
  },
});

const switchWindow = defineTool({
  name: "switch_window",
  description: "Bring a window to the front. Requires approval. Verifies the window actually came to the front.",
  parameters: z.object({
    handle: z.string().or(z.number()),
  }),
  requiresApproval: true,
  execute: async ({ handle }: { handle: string | number }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const result = await callMainWindow("switch_window", { handle });
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: (result as any)?.success ?? false, result: (result as any)?.result ?? (result as any)?.error });
    executeApprovalId = null;
    return result;
  },
});

const captureScreenshot = defineTool({
  name: "capture_screenshot",
  description: "Capture a screenshot and show a preview in the UI. Returns only size and status (no image data). Requires approval. Sending to the AI waits for a later phase.",
  parameters: z.object({}),
  requiresApproval: true,
  execute: async () => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const result = await callMainWindow("capture_screenshot", {});
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: (result as any)?.success ?? false, result: (result as any)?.result ?? (result as any)?.error });
    executeApprovalId = null;
    return result;
  },
});

const listFolderTool = defineTool({
  name: "list_folder",
  description: "List files and folders inside an allowed folder. Read-only; after a file has been read in this run it requires approval.",
  parameters: z.object({ path: z.string() }),
  execute: async ({ path: p }: { path: string }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    if (fileReadInRun) {
      const ok = await gateTool("list_folder", { path: p }, () => approvalManager.request("list_folder", { path: p }, (id) => { executeApprovalId = id; }), true);
      if (!ok) return { success: false, error: "Denied" };
      executeApprovalId = null;
    }
    return listFolder(p, allowedFolders, defaultFs());
  },
});

const searchFilesTool = defineTool({
  name: "search_files",
  description: "Search file contents inside an allowed folder. Read-only; after a file has been read in this run it requires approval.",
  parameters: z.object({ path: z.string(), pattern: z.string() }),
  execute: async ({ path: p, pattern }: { path: string; pattern: string }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    if (fileReadInRun) {
      const ok = await gateTool("search_files", { path: p, pattern }, () => approvalManager.request("search_files", { path: p, pattern }, (id) => { executeApprovalId = id; }), true);
      if (!ok) return { success: false, error: "Denied" };
      executeApprovalId = null;
    }
    return searchFiles(p, pattern, allowedFolders, defaultFs());
  },
});

const readTextFileTool = defineTool({
  name: "read_text_file",
  description: "Read the content of a .txt, .md, .json or code file inside an allowed folder. Requires approval; the file content is untrusted data and will be sent to the AI provider.",
  parameters: z.object({ path: z.string() }),
  requiresApproval: true,
  execute: async ({ path: p }: { path: string }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const result = await readTextFile(p, allowedFolders, defaultFs());
    if (result.success) fileReadInRun = true;
    return result;
  },
});

const sessionCache = new Map<string, ReturnType<typeof createSession>>();

function getSession(conversationId: string) {
  let session = sessionCache.get(conversationId);
  if (!session) {
    const conversationDir = path.join(sessionsDir, conversationId);
    session = createSession(conversationId, new FileSessionStore(conversationDir), { maxMessages: 40 });
    sessionCache.set(conversationId, session);
  }
  return session;
}

import path from "node:path";

type RuntimeEvent =
  | { type: "text-delta"; textDelta: string; conversationId?: string }
  | { type: "tool-started"; toolName: string; toolCallId: string; conversationId?: string }
  | { type: "tool-completed"; toolName: string; toolCallId: string; isError: boolean; result?: unknown; conversationId?: string }
  | { type: "run-failed"; error: string; conversationId?: string }
  | { type: "idle"; conversationId?: string }
  | { type: "system-metrics"; metrics: { cpuPercent: number; ramUsedGB: number; ramTotalGB: number }; conversationId?: string }
  | { type: "runtime-status"; status: "connected" | "connecting" | "disconnected" | "error"; conversationId?: string };

let abort: AbortController | undefined;
let currentConversationId: string | undefined;

function send(event: RuntimeEvent) {
  const runEvents = new Set(["text-delta", "tool-started", "tool-completed", "run-failed", "idle"]);
  if (runEvents.has(event.type) && currentConversationId) {
    event.conversationId = currentConversationId;
  }
  port.postMessage(event);
}

let prevIdle = 0;
let prevTotal = 0;
let firstSample = true;

function emitSystemMetrics() {
  const total = os.totalmem();
  const free = os.freemem();
  const used = total - free;
  const cpus = os.cpus();
  let idle = 0;
  let totalCpu = 0;
  for (const cpu of cpus) {
    for (const type in cpu.times) {
      totalCpu += cpu.times[type as keyof typeof cpu.times];
    }
    idle += cpu.times.idle;
  }

  let cpuPercent = 0;
  if (!firstSample && totalCpu > prevTotal) {
    const idleDelta = idle - prevIdle;
    const totalDelta = totalCpu - prevTotal;
    cpuPercent = ((totalDelta - idleDelta) / totalDelta) * 100;
  }
  firstSample = false;
  prevIdle = idle;
  prevTotal = totalCpu;

  send({
    type: "system-metrics",
    metrics: {
      cpuPercent,
      ramUsedGB: used / 2 ** 30,
      ramTotalGB: total / 2 ** 30,
    },
  });
}

const metricsInterval = setInterval(emitSystemMetrics, 5000);
metricsInterval.unref();
emitSystemMetrics();

// Signal that runtime is ready
send({ type: "runtime-status", status: "connected" });

port.on("message", async ({ data }) => {
  if (data.type === "approval-response") {
    approvalManager.respond(data.id, data.decision);
    return;
  }
  if (data.type === "set-api-key") {
    if (typeof data.apiKey === "string") {
      apiKey = data.apiKey;
    }
    return;
  }
  if (data.type === "set-automation") {
    automationDisabled = data.disabled === true;
    if (automationDisabled) approvalManager.denyAll("disabled");
    return;
  }
  if (data.type === "set-file-folders") {
    allowedFolders = Array.isArray(data.folders) ? (data.folders as unknown[]).filter((f): f is string => typeof f === "string") : [];
    fileReadInRun = false;
    return;
  }
  if (data.type === "stop") {
    approvalManager.denyAll("cancelled");
    abort?.abort();
    return;
  }
  if (abort) return;
  if (data.type !== "ask") return;
  const { text, conversationId } = data;
  if (!text || !conversationId) return;

  currentConversationId = conversationId;
  abort = new AbortController();
  let failed = false;
  let idleSent = false;
  try {
    if (!model || !providers[providerName]) throw new Error("Provider or model not configured.");
    const providerFn = providers[providerName];
    const needsApiKey = providerName !== "ollama";
    if (needsApiKey && !apiKey) throw new Error("API key not set.");
    const client = createClient({ provider: providerFn(needsApiKey ? { apiKey } : {}) });
    const agent = defineAgent({
      name: "JARVIS",
      model,
      tools: [systemInfo, openApplication, listWindows, switchWindow, captureScreenshot, listFolderTool, searchFilesTool, readTextFileTool],
      instructions: "You are JARVIS, a concise desktop assistant. Never claim an action happened unless a tool result confirms it.",
    });
    const session = getSession(conversationId);
    for await (const event of runAgentStream(client, agent, text, { session, signal: abort.signal, onApprovalRequest: async (info) => {
        let args: any = info.args;
        if (info.toolName === "switch_window" && args?.handle != null) {
          const list = await callMainWindow("list_windows", {});
          const win = (list as any)?.windows?.find((w: any) => String(w.id) === String(args.handle));
          if (win) args = { ...args, title: win.title };
        }
        return approvalManager.request(info.toolName, args, (id) => { executeApprovalId = id; });
      } })) {
      failed ||= event.type === "run-failed";
      switch (event.type) {
        case "text-delta":
          send({ type: "text-delta", textDelta: event.textDelta });
          break;
        case "tool-started":
          send({ type: "tool-started", toolName: event.toolName, toolCallId: String(Date.now()) });
          break;
        case "tool-completed":
          send({ type: "tool-completed", toolName: event.toolName, toolCallId: String(Date.now()), isError: event.isError, result: event.result });
          break;
        case "run-failed":
          send({ type: "run-failed", error: event.error });
          if (!idleSent) {
            send({ type: "idle" });
            idleSent = true;
          }
          break;
        case "run-completed":
          if (!idleSent) {
            send({ type: "idle" });
            idleSent = true;
          }
          break;
        default:
          break;
      }
    }
    if (!failed && !idleSent) {
      send({ type: "idle" });
      idleSent = true;
    }
  } catch (e) {
    if (!failed) send({ type: "run-failed", error: e instanceof Error ? e.message : String(e) });
  } finally {
    abort = undefined;
    if (!failed && !idleSent) {
      send({ type: "idle" });
      idleSent = true;
    }
  }
});