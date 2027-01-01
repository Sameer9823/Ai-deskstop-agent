import assert from "node:assert";
import { APPROVAL_TIMEOUT_MS, ALLOWED_APPS, checkAutomationEnabled, resolveRequest, timedOut, validateApp } from "./src/shared/permissions.ts";
import { runOpenApp } from "./src/shared/openApp.ts";
import { ApprovalManager } from "./src/shared/approvals.ts";
import { ApprovalStore } from "./src/shared/approvalStore.ts";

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
  const res = await runOpenApp("unknown_app", true, true, spawn);
  assert.strictEqual(res.success, false);
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(validateApp("calc").valid, false);
  assert.strictEqual(ALLOWED_APPS.has("notepad"), true);
  console.log("PASS unknown app rejected");
}

async function testApprovalClosedOnStop() {
  const sent = [];
  const am = new ApprovalManager((m) => sent.push(m));
  const p = am.request("open_application", { app: "notepad" });
  assert.strictEqual(sent[0].type, "approval-request");
  assert.strictEqual(am.denyAll("cancelled"), 1);
  const allowed = await p;
  assert.strictEqual(allowed, false);
  const closed = sent.find((m) => m.type === "approval-closed");
  assert.strictEqual(closed.decision, "cancelled");
  console.log("PASS approval-closed on stop/cancel");
}

async function testApprovalDisabledDeniesAll() {
  const sent = [];
  const am = new ApprovalManager((m) => sent.push(m));
  const p1 = am.request("open_application", { app: "notepad" });
  const p2 = am.request("open_application", { app: "calculator" });
  assert.strictEqual(am.denyAll("disabled"), 2);
  assert.strictEqual(await p1, false);
  assert.strictEqual(await p2, false);
  const closed = sent.filter((m) => m.type === "approval-closed");
  assert.strictEqual(closed.length, 2);
  assert.ok(closed.every((m) => m.decision === "cancelled"));
  console.log("PASS disable denies all pending");
}

async function testApproveAllowsAndClosed() {
  const sent = [];
  const am = new ApprovalManager((m) => sent.push(m));
  const p = am.request("open_application", { app: "notepad" });
  const id = sent[0].id;
  assert.strictEqual(am.respond(id, "allow"), true);
  assert.strictEqual(await p, true);
  const closed = sent.find((m) => m.type === "approval-closed");
  assert.strictEqual(closed.decision, "allow");
  console.log("PASS approve resolves allow");
}

async function testReusedRespondIgnored() {
  const sent = [];
  const am = new ApprovalManager((m) => sent.push(m));
  const p = am.request("open_application", { app: "notepad" });
  const id = sent[0].id;
  assert.strictEqual(am.respond(id, "allow"), true);
  assert.strictEqual(am.respond(id, "deny"), false);
  assert.strictEqual(await p, true);
  console.log("PASS reused approval id ignored");
}

async function testStoreKeepsPendingUntilResult() {
  const store = new ApprovalStore();
  store.add("1", "open_application", { app: "notepad" });
  assert.strictEqual(store.respond("1", "allow"), true);
  // second response ignored
  assert.strictEqual(store.respond("1", "deny"), false);
  // result ties to own id and removes it
  const p = store.recordResult("1");
  assert.ok(p);
  assert.strictEqual(store.get("1"), undefined);
  // unknown id ignored
  assert.strictEqual(store.respond("nope", "allow"), false);
  console.log("PASS store keeps pending until result, ignores second response");
}

async function main() {
  await testDenySpawnsNothing();
  await testAllowSpawnsOnce();
  await testTimeoutDenies();
  await testDisabledBlocks();
  await testReusedIdIgnored();
  await testUnknownAppRejected();
  await testApprovalClosedOnStop();
  await testApprovalDisabledDeniesAll();
  await testApproveAllowsAndClosed();
  await testReusedRespondIgnored();
  await testStoreKeepsPendingUntilResult();
  console.log("All phase 4a tests passed");
}
main().catch((e) => { console.error(e); process.exit(1); });
