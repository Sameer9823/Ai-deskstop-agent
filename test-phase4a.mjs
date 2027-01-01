import assert from "node:assert";
import { APPROVAL_TIMEOUT_MS, ALLOWED_APPS, createAuditLog, resolveRequest, timedOut, validateApp, checkAutomationEnabled } from "./src/shared/permissions.ts";

async function testDenyRunsNothing() {
  const requests = new Map([["r1", { id: "r1", toolName: "open_application", args: { app: "notepad" } }]]);
  const allowed = resolveRequest(requests, "r1", "deny");
  assert.strictEqual(allowed, false);
  assert.strictEqual(requests.has("r1"), false);
  console.log("PASS deny runs nothing");
}

async function testTimeoutDenies() {
  const createdAt = new Map([["r1", 0]]);
  assert.strictEqual(timedOut(new Map([["r1", {}]]), "r1", APPROVAL_TIMEOUT_MS + 1, createdAt), true);
  assert.strictEqual(timedOut(new Map([["r1", {}]]), "r1", APPROVAL_TIMEOUT_MS - 1, createdAt), false);
  console.log("PASS timeout denies");
}

async function testUnknownAppRejected() {
  assert.strictEqual(validateApp("cmd").valid, false);
  assert.strictEqual(validateApp("notepad").valid, true);
  assert.strictEqual(validateApp("calc").valid, false);
  console.log("PASS unknown app rejected");
}

async function testReusedIdIgnored() {
  const requests = new Map([["r1", { id: "r1", toolName: "open_application", args: {} }]]);
  assert.strictEqual(resolveRequest(requests, "r1", "allow"), true);
  assert.strictEqual(resolveRequest(requests, "r1", "deny"), false);
  console.log("PASS reused request ID ignored");
}

async function testDisabledBlocks() {
  assert.strictEqual(checkAutomationEnabled(false, "open_application").allowed, false);
  assert.strictEqual(checkAutomationEnabled(true, "open_application").allowed, true);
  console.log("PASS disabled automation blocks tool");
}

async function main() {
  await testDenyRunsNothing();
  await testTimeoutDenies();
  await testUnknownAppRejected();
  await testReusedIdIgnored();
  await testDisabledBlocks();
  console.log("All phase 4a tests passed");
}
main().catch((e) => { console.error(e); process.exit(1); });
