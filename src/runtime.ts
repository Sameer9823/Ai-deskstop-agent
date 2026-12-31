// Runs in an Electron utilityProcess: holds API keys and the SamAI agent.
import os from "node:os";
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

const providers = { openai, anthropic, google, groq, ollama };
const sessionsDir = process.argv[2];
const providerName = process.argv[3] as keyof typeof providers;
const model = process.argv[4];
const apiKey = process.argv[5] || undefined;
const port = process.parentPort;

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

const session = createSession("main", new FileSessionStore(sessionsDir), { maxMessages: 40 });
let abort: AbortController | undefined;

function send(event: object) {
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
      networkUpKBps: 0,
      networkDownKBps: 0,
    },
  });
}

setInterval(emitSystemMetrics, 5000);
emitSystemMetrics();

// Signal that runtime is ready
send({ type: "runtime-status", status: "connected" });

port.on("message", async ({ data }) => {
  if (data.type === "stop") return abort?.abort();
  if (abort) return;
  abort = new AbortController();
  let failed = false;
  let idleSent = false;
  try {
    if (!model || !providers[providerName]) throw new Error("Provider or model not configured.");
    const providerFn = providers[providerName];
    const client = createClient({ provider: providerFn({ apiKey }) });
    const agent = defineAgent({
      name: "JARVIS",
      model,
      tools: [systemInfo],
      instructions: "You are JARVIS, a concise desktop assistant. Never claim an action happened unless a tool result confirms it.",
    });
    for await (const event of runAgentStream(client, agent, data.text, { session, signal: abort.signal })) {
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