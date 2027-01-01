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

const providers = { openai, anthropic, google, groq, ollama };
const sessionsDir = process.argv[2];
const providerName = process.argv[3] as keyof typeof providers;
const model = process.argv[4];
let apiKey = process.argv[5] || undefined;
const port = process.parentPort;

const pendingApprovals = new Map<string, (allow: boolean) => void>();
let approvalSeq = 0;

function requestApproval(toolName: string, args: unknown): Promise<boolean> {
  return new Promise((resolve) => {
    const id = String(++approvalSeq);
    pendingApprovals.set(id, resolve);
    port?.postMessage({ type: "approval-request", id, toolName, args });
    setTimeout(() => {
      if (pendingApprovals.has(id)) {
        pendingApprovals.delete(id);
        resolve(false);
      }
    }, 60000);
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
    return runOpenApp(app, true, !automationDisabled, ((exe: string, args: string[], opts: any) => spawn(exe, args, opts)) as any);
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

setInterval(emitSystemMetrics, 5000);
emitSystemMetrics();

// Signal that runtime is ready
send({ type: "runtime-status", status: "connected" });

port.on("message", async ({ data }) => {
  if (data.type === "approval-response") {
    const resolve = pendingApprovals.get(data.id);
    if (resolve) {
      pendingApprovals.delete(data.id);
      resolve(data.decision === "allow");
    }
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
    return;
  }
  if (data.type === "stop") {
    for (const resolve of pendingApprovals.values()) resolve(false);
    pendingApprovals.clear();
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
      tools: [systemInfo, openApplication],
      instructions: "You are JARVIS, a concise desktop assistant. Never claim an action happened unless a tool result confirms it.",
    });
    const session = getSession(conversationId);
    for await (const event of runAgentStream(client, agent, text, { session, signal: abort.signal, onApprovalRequest: (info) => requestApproval(info.toolName, info.args) })) {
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