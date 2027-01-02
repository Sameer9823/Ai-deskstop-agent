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
import { APP_EXECUTABLES } from "./shared/permissions";
import { ApprovalManager } from "./shared/approvals";
import { createFileTools } from "./shared/fileToolsRuntime";
import { createMemoryTools } from "./shared/memoryToolsRuntime";
import { createVisionTools } from "./shared/visionToolsRuntime";
import { createSystemTools } from "./shared/systemToolsRuntime";
import { runPowerShell } from "./shared/windowPowerShell";
import { ProcessRunner } from "./shared/windowTools";
import { moveMouse, clickMouse, dragMouse, typeText, sendHotkey, closeWindow, screenshotResult, executeTerminal } from "./shared/windowTools";
import { 
  browserOpen, 
  browserSearch, 
  browserRead, 
  browserClick, 
  browserType, 
  browserClose, 
  browserScreenshot, 
  browserWait 
} from "./shared/browserTools";
import { writeFile, deleteToRecycleBin, renameFile, readOfficeFile, createDocument, defaultFs } from "./shared/fileTools";

let allowedFolders: string[] = [];
const fileDataByConv = new Map<string, boolean>();

async function hasFileData(conv: string): Promise<boolean> {
  if (fileDataByConv.has(conv)) return fileDataByConv.get(conv)!;
  // initialize from history
  const session = sessionCache.get(conv);
  let val = false;
  if (session) {
    try {
      const msgs = await session.getMessages();
      val = historyHasFileData(msgs);
    } catch {}
  }
  fileDataByConv.set(conv, val);
  return val;
}
function markFileData(conv: string): void {
  fileDataByConv.set(conv, true);
}
function historyHasFileData(messages: any[]): boolean {
  for (const m of messages || []) {
    const content = Array.isArray(m?.content) ? m.content : [];
    for (const part of content) {
      if (part?.type === "tool-result" && part?.result?.success === true && ["list_folder","search_files","read_text_file"].includes(part?.toolName)) {
        return true;
      }
    }
  }
  return false;
}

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

let automationDisabled = false;

// Shells are left out on purpose: commands go through execute_terminal.
const APPS = ["notepad", "calculator", "vscode", "chrome", "edge", "firefox", "explorer", "snippingtool"] as const;

const fullAccess = process.env.JARVIS_FULL_ACCESS === "1";

const runPowerShellTool = defineTool({
  name: "run_powershell",
  description: "Run any PowerShell script on this Windows laptop: apps, files, volume, brightness, settings, processes. Use when no other tool fits.",
  parameters: z.object({ script: z.string().max(4000) }),
  requiresApproval: true,
  execute: async ({ script }: { script: string }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const run = await runPowerShell(script, {}, spawn, 60000);
    const result = { success: run.exitCode === 0, stdout: run.stdout.slice(0, 4000), error: run.stderr.slice(0, 1000) };
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: result.success, result: result.success ? result.stdout.slice(0, 200) : result.error });
    executeApprovalId = null;
    return result;
  },
});

const openApplication = defineTool({
  name: "open_application",
  description: "Open a desktop application on the user's screen.",
  parameters: z.object({
    app: z.enum(APPS),
  }),
  requiresApproval: true,
  execute: async ({ app }: { app: (typeof APPS)[number] }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    // Start-Process also finds apps that are not on PATH, such as chrome.exe.
    const run = await runPowerShell("$ErrorActionPreference = 'Stop'; Start-Process -FilePath $env:JARVIS_APP; Start-Sleep -Milliseconds 1500", { JARVIS_APP: APP_EXECUTABLES[app] });
    const result = run.exitCode === 0
      ? { success: true, result: `Started ${app}` }
      : { success: false, error: `Could not start ${app}. Is it installed?` };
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

const moveMouseTool = defineTool({
  name: "move_mouse",
  description: "Move the mouse cursor to specified screen coordinates (x, y). Requires approval.",
  parameters: z.object({
    x: z.number().int().min(0),
    y: z.number().int().min(0),
  }),
  requiresApproval: true,
  execute: async ({ x, y }: { x: number; y: number }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const runner: ProcessRunner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
    const result = await moveMouse(runner, x, y);
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: result.success, result: result.success ? "Mouse moved" : result.error });
    executeApprovalId = null;
    return result;
  },
});

const clickMouseTool = defineTool({
  name: "click_mouse",
  description: "Click the mouse at the current cursor position. Button: left, right, or middle. Requires approval.",
  parameters: z.object({
    button: z.enum(["left", "right", "middle"]).default("left"),
  }),
  requiresApproval: true,
  execute: async ({ button }: { button: "left" | "right" | "middle" }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const runner: ProcessRunner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
    const result = await clickMouse(runner, button);
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: result.success, result: result.success ? "Mouse clicked" : result.error });
    executeApprovalId = null;
    return result;
  },
});

const dragMouseTool = defineTool({
  name: "drag_mouse",
  description: "Drag the mouse from start coordinates to end coordinates. Requires approval.",
  parameters: z.object({
    startX: z.number().int().min(0),
    startY: z.number().int().min(0),
    endX: z.number().int().min(0),
    endY: z.number().int().min(0),
    durationMs: z.number().int().min(1).default(500),
  }),
  requiresApproval: true,
  execute: async ({ startX, startY, endX, endY, durationMs }: { startX: number; startY: number; endX: number; endY: number; durationMs?: number }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const runner: ProcessRunner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
    const result = await dragMouse(runner, startX, startY, endX, endY, durationMs ?? 500);
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: result.success, result: result.success ? "Mouse dragged" : result.error });
    executeApprovalId = null;
    return result;
  },
});

const typeTextTool = defineTool({
  name: "type_text",
  description: "Type text using the keyboard. Requires approval.",
  parameters: z.object({
    text: z.string().max(1000),
    window: z.string().describe("Title or app name of the window to type into, e.g. Notepad"),
  }),
  requiresApproval: true,
  execute: async ({ text, window }: { text: string; window: string }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const runner: ProcessRunner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
    const result = await typeText(runner, text, window);
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: result.success, result: result.success ? "Text typed" : result.error });
    executeApprovalId = null;
    return result;
  },
});

const sendHotkeyTool = defineTool({
  name: "send_hotkey",
  description: "Send a keyboard hotkey combination (e.g., Ctrl+S = [17, 83], Alt+F4 = [18, 115]). Requires approval.",
  parameters: z.object({
    keys: z.array(z.number().int().min(1)).min(1).max(5),
    delayMs: z.number().int().min(1).default(50),
    window: z.string().describe("Title or app name of the window that should receive the keys"),
  }),
  requiresApproval: true,
  execute: async ({ keys, delayMs, window }: { keys: number[]; delayMs?: number; window: string }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const runner: ProcessRunner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
    const result = await sendHotkey(runner, keys, delayMs ?? 50, window);
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: result.success, result: result.success ? "Hotkey sent" : result.error });
    executeApprovalId = null;
    return result;
  },
});

const closeWindowTool = defineTool({
  name: "close_window",
  description: "Close a window by its handle. Requires approval.",
  parameters: z.object({
    handle: z.string().or(z.number()),
  }),
  requiresApproval: true,
  execute: async ({ handle }: { handle: string | number }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const runner: ProcessRunner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
    const result = await closeWindow(runner, handle);
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: result.success, result: result.success ? "Window closed" : result.error });
    executeApprovalId = null;
    return result;
  },
});

const executeTerminalTool = defineTool({
  name: "execute_terminal",
  description: "Execute an allowed command in the terminal. Commands are validated against an allowlist. Requires approval.",
  parameters: z.object({
    command: z.string().max(500),
    cwd: z.string().optional(),
  }),
  requiresApproval: true,
  execute: async ({ command, cwd }: { command: string; cwd?: string }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const runner: ProcessRunner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
    const result = await executeTerminal(runner, command, cwd);
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: result.success, result: result.success ? `stdout: ${result.stdout?.slice(0, 200)}` : result.error });
    executeApprovalId = null;
    return result;
  },
});

const terminalTool = defineTool({
  name: "terminal",
  description: "Execute an allowed command in the terminal. Commands are validated against an allowlist. Requires approval.",
  parameters: z.object({
    command: z.string().max(500),
    cwd: z.string().optional(),
  }),
  requiresApproval: true,
  execute: async ({ command, cwd }: { command: string; cwd?: string }) => {
    if (automationDisabled) return { success: false, error: "Automation disabled" };
    const runner: ProcessRunner = { run: (script: string, env: Record<string, string>) => runPowerShell(script, env) };
    const result = await executeTerminal(runner, command, cwd);
    port?.postMessage({ type: "approval-result", id: executeApprovalId, success: result.success, result: result.success ? `stdout: ${result.stdout?.slice(0, 200)}` : result.error });
    executeApprovalId = null;
    return result;
  },
});

const fileTools = createFileTools({
  getAllowedFolders: () => allowedFolders,
  isAutomationDisabled: () => automationDisabled,
  getConversationId: () => currentConversationId,
  hasFileData: (conv) => hasFileData(conv),
  markFileData: (conv) => markFileData(conv),
  requestApproval: (toolName, args, onId, message) => approvalManager.request(toolName, args, onId, message),
  audit: (tool, p, decision, result) => { port?.postMessage({ type: "file-audit", tool, path: p, decision, result }); },
  getApprovalId: () => executeApprovalId,
  setApprovalId: (id) => { executeApprovalId = id; },
  postApprovalResult: (id, success, result) => { port?.postMessage({ type: "approval-result", id, success, result }); },
});

const memoryTools = createMemoryTools({
  isAutomationDisabled: () => automationDisabled,
  getConversationId: () => currentConversationId,
  requestApproval: (toolName, args, onId, message) => approvalManager.request(toolName, args, onId, message),
  audit: (tool, action, decision, result) => { port?.postMessage({ type: "memory-audit", tool, action, decision, result }); },
  getApprovalId: () => executeApprovalId,
  setApprovalId: (id) => { executeApprovalId = id; },
  postApprovalResult: (id, success, result) => { port?.postMessage({ type: "approval-result", id, success, result }); },
});

const visionTools = createVisionTools({
  isAutomationDisabled: () => automationDisabled,
  getConversationId: () => currentConversationId,
  requestApproval: (toolName, args, onId, message) => approvalManager.request(toolName, args, onId, message),
  audit: (tool, action, decision, result) => { port?.postMessage({ type: "vision-audit", tool, action, decision, result }); },
  getApprovalId: () => executeApprovalId,
  setApprovalId: (id) => { executeApprovalId = id; },
  postApprovalResult: (id, success, result) => { port?.postMessage({ type: "approval-result", id, success, result }); },
});

const systemTools = createSystemTools({
  isAutomationDisabled: () => automationDisabled,
  getConversationId: () => currentConversationId,
  requestApproval: (toolName, args, onId, message) => approvalManager.request(toolName, args, onId, message),
  audit: (tool, action, decision, result) => { port?.postMessage({ type: "system-audit", tool, action, decision, result }); },
  getApprovalId: () => executeApprovalId,
  setApprovalId: (id) => { executeApprovalId = id; },
  postApprovalResult: (id, success, result) => { port?.postMessage({ type: "approval-result", id, success, result }); },
});

const listFolderTool = fileTools.listFolderTool;
const searchFilesTool = fileTools.searchFilesTool;
const readTextFileTool = fileTools.readTextFileTool;
const writeFileTool = fileTools.writeFileTool;
const deleteFileTool = fileTools.deleteFileTool;
const renameFileTool = fileTools.renameFileTool;
const readOfficeFileTool = fileTools.readOfficeFileTool;
const createDocumentTool = fileTools.createDocumentTool;

const listMemoryTool = memoryTools.listMemoryTool;
const searchMemoryTool = memoryTools.searchMemoryTool;
const addMemoryTool = memoryTools.addMemoryTool;
const updateMemoryTool = memoryTools.updateMemoryTool;
const deleteMemoryTool = memoryTools.deleteMemoryTool;
const toggleMemoryTool = memoryTools.toggleMemoryTool;
const exportMemoryTool = memoryTools.exportMemoryTool;
const importMemoryTool = memoryTools.importMemoryTool;

const getVisionConsentTool = visionTools.getVisionConsentTool;
const setVisionConsentTool = visionTools.setVisionConsentTool;
const analyzeScreenshotTool = visionTools.analyzeScreenshotTool;
const saveScreenshotTool = visionTools.saveScreenshotTool;
const listScreenshotsTool = visionTools.listScreenshotsTool;
const deleteScreenshotTool = visionTools.deleteScreenshotTool;

const getSystemSummaryTool = systemTools.getSystemSummaryTool;
const getDiskInfoTool = systemTools.getDiskInfoTool;
const getBatteryInfoTool = systemTools.getBatteryInfoTool;
const getNetworkInfoTool = systemTools.getNetworkInfoTool;
const getProcessListTool = systemTools.getProcessListTool;
const listAlertsTool = systemTools.listAlertsTool;
const acknowledgeAlertTool = systemTools.acknowledgeAlertTool;
const checkThresholdsTool = systemTools.checkThresholdsTool;
const listRemindersTool = systemTools.listRemindersTool;
const addReminderTool = systemTools.addReminderTool;
const completeReminderTool = systemTools.completeReminderTool;
const deleteReminderTool = systemTools.deleteReminderTool;
const listBackgroundTasksTool = systemTools.listBackgroundTasksTool;
const addBackgroundTaskTool = systemTools.addBackgroundTaskTool;
const updateBackgroundTaskTool = systemTools.updateBackgroundTaskTool;
const cancelBackgroundTaskTool = systemTools.cancelBackgroundTaskTool;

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
      tools: [
        systemInfo,
        openApplication,
        ...(fullAccess ? [runPowerShellTool] : []),
        listWindows,
        switchWindow,
        captureScreenshot,
        moveMouseTool,
        clickMouseTool,
        dragMouseTool,
        typeTextTool,
        sendHotkeyTool,
        closeWindowTool,
        executeTerminalTool,
        writeFileTool,
        deleteFileTool,
        renameFileTool,
        readOfficeFileTool,
        createDocumentTool,
        terminalTool,
        listFolderTool,
        searchFilesTool,
        readTextFileTool,
        listMemoryTool,
        searchMemoryTool,
        addMemoryTool,
        updateMemoryTool,
        deleteMemoryTool,
        toggleMemoryTool,
        exportMemoryTool,
        importMemoryTool,
        getVisionConsentTool,
        setVisionConsentTool,
        analyzeScreenshotTool,
        saveScreenshotTool,
        listScreenshotsTool,
        deleteScreenshotTool,
        getSystemSummaryTool,
        getDiskInfoTool,
        getBatteryInfoTool,
        getNetworkInfoTool,
        getProcessListTool,
        listAlertsTool,
        acknowledgeAlertTool,
        checkThresholdsTool,
        listRemindersTool,
        addReminderTool,
        completeReminderTool,
        deleteReminderTool,
        listBackgroundTasksTool,
        addBackgroundTaskTool,
        updateBackgroundTaskTool,
        cancelBackgroundTaskTool,
        browserOpen,
        browserSearch,
        browserRead,
        browserClick,
        browserType,
        browserClose,
        browserScreenshot,
        browserWait,
      ],
      instructions: "You are JARVIS, a concise desktop assistant. Never claim an action happened unless a tool result confirms it. To write in an app, call open_application, then type_text with that app as the window. To show a website to the user, use browser_open.",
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