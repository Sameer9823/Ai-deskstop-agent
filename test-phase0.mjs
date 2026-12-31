import assert from "node:assert";
import { buildRuntimeArgs, hasApiKeyInArgs } from "./src/shared/runtimeArgs.ts";
import { RuntimeLauncher } from "./src/shared/runtimeLauncher.ts";

async function testNoKeyInArgs() {
  const args = buildRuntimeArgs("openai", "gpt-4o", "/tmp/sessions");
  assert.strictEqual(hasApiKeyInArgs(args), false);
  console.log("PASS no key in args");
}

async function testCrashRestartResendsKey() {
  let spawned;
  let keySent = false;
  const launcher = new RuntimeLauncher({
    spawn: (args) => {
      spawned = { args, postMessage: (m) => { if (m?.type === "set-api-key") keySent = true; }, kill: () => {} };
      return spawned;
    },
    getRuntimeArgs: async () => ({ provider: "openai", model: "gpt-4o" }),
    getApiKey: async () => "secret",
    sessionsDir: "/tmp/sessions",
  });
  await launcher.launch();
  assert.ok(spawned);
  assert.ok(keySent, "API key not resent");
  console.log("PASS crash restart resends key");
}

async function main() {
  await testNoKeyInArgs();
  await testCrashRestartResendsKey();
  console.log("All phase 0 tests passed");
}
main().catch((e) => { console.error(e); process.exit(1); });
