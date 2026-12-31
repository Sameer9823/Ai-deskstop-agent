// Runs in an Electron utilityProcess: holds API keys and the SamAI agent.
import os from "node:os";
import { z } from "zod";
import { createClient, createSession, defineAgent, defineTool, FileSessionStore, runAgentStream,
  openai, anthropic, google, groq, ollama } from "samai-sdk";

const providers = { openai, anthropic, google, groq, ollama };
const name = (process.env.JARVIS_PROVIDER ?? "openai") as keyof typeof providers;
const model = process.env.JARVIS_MODEL;
const port = process.parentPort;

const systemInfo = defineTool({
  name: "get_system_info",
  description: "Read this computer's RAM, CPU core count and uptime.",
  parameters: z.object({}),
  timeoutMs: 5000,
  execute: async () => ({ totalGB: os.totalmem() / 2 ** 30, freeGB: os.freemem() / 2 ** 30, cpus: os.cpus().length, uptimeSeconds: os.uptime() }),
});

const session = createSession("main", new FileSessionStore(process.argv[2]), { maxMessages: 40 });
let abort: AbortController | undefined;

port.on("message", async ({ data }) => {
  if (data.type === "stop") return abort?.abort();
  if (abort) return;
  abort = new AbortController();
  let failed = false;
  try {
    if (!model || !providers[name]) throw new Error("Set JARVIS_PROVIDER and JARVIS_MODEL, then restart.");
    const client = createClient({ provider: providers[name]() });
    const agent = defineAgent({ name: "JARVIS", model, tools: [systemInfo],
      instructions: "You are JARVIS, a concise desktop assistant. Never claim an action happened unless a tool result confirms it." });
    for await (const event of runAgentStream(client, agent, data.text, { session, signal: abort.signal }))
    {
      failed ||= event.type === "run-failed";
      port.postMessage(event);
    }
  } catch (e) {
    if (!failed) port.postMessage({ type: "run-failed", error: e instanceof Error ? e.message : String(e) });
  } finally {
    abort = undefined;
    port.postMessage({ type: "idle" });
  }
});
