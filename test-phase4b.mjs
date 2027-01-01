import assert from "node:assert";
import { listWindows, switchWindow, screenshotResult, isValidHandle } from "./src/shared/windowTools.ts";

function makeRunner(stdout, exitCode = 0) {
  return {
    run: async (_script, _args) => ({ stdout, exitCode }),
  };
}

async function testInvalidHandleRejected() {
  const res = await switchWindow("abc", new Set(["123"]), makeRunner(""));
  assert.strictEqual(res.success, false);
  assert.ok(res.error);
  const res2 = await switchWindow(-5, new Set(["123"]), makeRunner(""));
  assert.strictEqual(res2.success, false);
  const res3 = await switchWindow(999, new Set(["123"]), makeRunner(""));
  assert.strictEqual(res3.success, false);
  assert.strictEqual(isValidHandle("123", new Set(["123"])), true);
  assert.strictEqual(isValidHandle(0, new Set(["123"])), false);
  console.log("PASS invalid handle rejected");
}

async function testFailedFocusReportsFailure() {
  const res = await switchWindow(123, new Set(["123"]), makeRunner('{"success":false}', 0));
  assert.strictEqual(res.success, false);
  assert.ok(res.error);
  console.log("PASS failed focus reports failure");
}

async function testSuccessfulFocus() {
  const res = await switchWindow(123, new Set(["123"]), makeRunner('{"success":true}', 0));
  assert.strictEqual(res.success, true);
  console.log("PASS successful focus");
}

async function testListWindows() {
  const res = await listWindows(makeRunner('[{"handle":100,"title":"Notepad"},{"handle":200,"title":"Calculator"}]', 0));
  assert.strictEqual(res.success, true);
  assert.strictEqual(res.windows.length, 2);
  assert.strictEqual(res.windows[0].title, "Notepad");
  console.log("PASS list windows");
}

async function testScreenshotNoImageData() {
  const res = screenshotResult(1920, 1080);
  assert.strictEqual(res.success, true);
  assert.strictEqual(res.width, 1920);
  assert.ok(!("imageBase64" in res));
  assert.ok(!("image" in res));
  console.log("PASS screenshot result has no image data");
}

async function main() {
  await testInvalidHandleRejected();
  await testFailedFocusReportsFailure();
  await testSuccessfulFocus();
  await testListWindows();
  await testScreenshotNoImageData();
  console.log("All phase 4b tests passed");
}
main().catch((e) => { console.error(e); process.exit(1); });
