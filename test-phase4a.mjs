import assert from "node:assert";
import { APPROVAL_TIMEOUT_MS, ALLOWED_APPS, checkAutomationEnabled, resolveRequest, timedOut, validateApp } from "./src/shared/permissions.ts";
import { runOpenApp } from "./src/shared/openApp.ts";

function makeSpawn() {
  const calls = [];
  const spawn = (exe) => {
    calls.push(exe);
    return {
      on(event, cb) {
        if (event === "spawn") setTimeout(() => cb(), 0);
        return this;
      },
    };
  };
  return { calls, spawn };
}

async function testDenySpawnsNothing() {
  const { calls, spawn } = makeSpawn();
  const res = await runOpenApp("notepad", false, true, spawn);
  assert.strictEqual(res.success, false);
  assert.strictEqual(calls.length, 0);
  console.log("PASS deny spawns nothing");
}

async function testAllowSpawnsOnce() {
  const { calls, spawn } = makeSpawn();
  const res = await runOpenApp("calculator", true, true, spawn);
  assert.strictEqual(res.success, true);
  assert.strictEqual(calls.length, 1);
  console.log("PASS allow spawns once");
}

async function testTimeoutDenies() {
  const requests = new Map([["r1", { id: "r1", toolName: "open_application", args: { app: "notepad" } }]]);
  const createdAt = new Map([["r1", 0]]);
  assert.strictEqual(timedOut(requests, "r1", APPROVAL_TIMEOUT_MS + 1, createdAt), true);
  const decision = timedOut(requests, "r1", APPROVAL_TIMEOUT_MS + 1, createdAt) ? "deny" : "allow";
  assert.strictEqual(resolveRequest(requests, "r1", decision), false);
  console.log("PASS timeout denies");
}

async function testDisabledBlocks() {
  const { calls, spawn } = makeSpawn();
  const res = await runOpenApp("notepad", true, false, spawn);
  assert.strictEqual(res.success, false);
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(checkAutomationEnabled(false, "open_application").allowed, false);
  console.log("PASS disabled blocks");
}

async function testReusedIdIgnored() {
  const requests = new Map([["r1", { id: "r1", toolName: "open_application", args: {} }]]);
  assert.strictEqual(resolveRequest(requests, "r1", "allow"), true);
  assert.strictEqual(resolveRequest(requests, "r1", "deny"), false);
  console.log("PASS reused request ID ignored");
}

async function testUnknownAppRejected() {
  const { calls, spawn } = makeSpawn();
  const res = await runOpenApp("cmd", true, true, spawn);
  assert.strictEqual(res.success, false);
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(validateApp("calc").valid, false);
  assert.strictEqual(ALLOWED_APPS.has("notepad"), true);
  console.log("PASS unknown app rejected");
}

async function main() {
  await testDenySpawnsNothing();
  await testAllowSpawnsOnce();
  await testTimeoutDenies();
  await testDisabledBlocks();
  await testReusedIdIgnored();
  await testUnknownAppRejected();
  console.log("All phase 4a tests passed");
}
main().catch((e) => { console.error(e); process.exit(1); });
