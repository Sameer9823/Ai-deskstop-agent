import assert from "node:assert";
import { Readable } from "node:stream";
import { listWindows, switchWindow, screenshotResult, isValidHandle, moveMouse, clickMouse, dragMouse, typeText, sendHotkey, closeWindow, LIST_SCRIPT } from "./src/shared/windowTools.ts";
import { buildPowerShellArgs, runPowerShell } from "./src/shared/windowPowerShell.ts";

function makeRunner(stdout = "", stderr = "", exitCode = 0) {
  return {
    run: async (_script, _env) => ({ stdout, stderr, exitCode }),
  };
}

async function testInvalidHandleRejected() {
  const res = await switchWindow("abc", new Set(["123"]), makeRunner());
  assert.strictEqual(res.success, false);
  assert.ok(res.error);
  const res2 = await switchWindow(-5, new Set(["123"]), makeRunner());
  assert.strictEqual(res2.success, false);
  const res3 = await switchWindow(999, new Set(["123"]), makeRunner());
  assert.strictEqual(res3.success, false);
  assert.strictEqual(isValidHandle("123", new Set(["123"])), true);
  assert.strictEqual(isValidHandle(0, new Set(["123"])), false);
  console.log("PASS invalid handle rejected");
}

async function testFailedFocusReportsFailure() {
  const res = await switchWindow(123, new Set(["123"]), makeRunner('{"success":false}', "", 0));
  assert.strictEqual(res.success, false);
  assert.ok(res.error);
  console.log("PASS failed focus reports failure");
}

async function testSuccessfulFocus() {
  const res = await switchWindow(123, new Set(["123"]), makeRunner('{"success":true}', "", 0));
  assert.strictEqual(res.success, true);
  console.log("PASS successful focus");
}

async function testListWindows() {
  const res = await listWindows(makeRunner('[{"handle":100,"title":"Notepad"},{"handle":200,"title":"Calculator"}]'));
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

async function testSpawnArgsAndEnv() {
  const calls = [];
  const fakeSpawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    const stdout = Readable.from(['[{"handle":1,"title":"X"}]']);
    const stderr = Readable.from([]);
    const handlers = {};
    const child = {
      stdout, stderr,
      on(ev, cb) { handlers[ev] = cb; return this; },
      kill() { setTimeout(() => handlers.close && handlers.close(0), 0); },
    };
    setImmediate(() => handlers.close && handlers.close(0));
    return child;
  };
  const res = await runPowerShell("script", { JARVIS_HWND: "123" }, fakeSpawn);
  assert.strictEqual(res.exitCode, 0);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].cmd, "powershell.exe");
  assert.strictEqual(calls[0].args[0], "-NoProfile");
  assert.strictEqual(calls[0].args[1], "-NonInteractive");
  assert.strictEqual(calls[0].args[2], "-EncodedCommand");
  // args[3] should be base64 of utf16le
  assert.strictEqual(calls[0].args[3], Buffer.from("script", "utf16le").toString("base64"));
  assert.strictEqual(calls[0].opts.env.JARVIS_HWND, "123");
  console.log("PASS spawn exact executable/args/env");
}

async function testResolvesOnCloseNotExit() {
  let resolveFn;
  const fakeSpawn = (cmd, args, opts) => {
    const stdout = Readable.from(["partial"]);
    const stderr = Readable.from([]);
    const handlers = {};
    const child = {
      stdout, stderr,
      on(ev, cb) { handlers[ev] = cb; return this; },
      kill() {},
    };
    // old implementation resolved on "exit"; ensure we wait for "close" and use its code
    setImmediate(() => handlers.exit && handlers.exit(0));
    setImmediate(() => handlers.close && handlers.close(3));
    return child;
  };
  const res = await runPowerShell("x", {}, fakeSpawn);
  assert.strictEqual(res.exitCode, 3, "should resolve on close with code 3, not exit code 0");
  console.log("PASS resolves on close not exit");
}

async function testEncodedCommand() {
  const args = buildPowerShellArgs("hello");
  assert.strictEqual(args.length, 4);
  assert.strictEqual(args[2], "-EncodedCommand");
  assert.strictEqual(args[3], Buffer.from("hello", "utf16le").toString("base64"));
  console.log("PASS encoded command");
}

async function testMoveMouse() {
  const res = await moveMouse(makeRunner('{"success":true}', "", 0), 100, 200);
  assert.strictEqual(res.success, true);
  console.log("PASS move mouse");
}

async function testClickMouse() {
  const res = await clickMouse(makeRunner('{"success":true}', "", 0), "left");
  assert.strictEqual(res.success, true);
  const res2 = await clickMouse(makeRunner('{"success":true}', "", 0), "right");
  assert.strictEqual(res2.success, true);
  console.log("PASS click mouse");
}

async function testDragMouse() {
  const res = await dragMouse(makeRunner('{"success":true}', "", 0), 0, 0, 100, 100, 300);
  assert.strictEqual(res.success, true);
  console.log("PASS drag mouse");
}

async function testTypeText() {
  const res = await typeText(makeRunner('{"success":true}', "", 0), "hello", 10);
  assert.strictEqual(res.success, true);
  console.log("PASS type text");
}

async function testSendHotkey() {
  const res = await sendHotkey(makeRunner('{"success":true}', "", 0), [17, 83], 30);
  assert.strictEqual(res.success, true);
  console.log("PASS send hotkey");
}

async function testCloseWindow() {
  const res = await closeWindow(makeRunner('{"success":true}', "", 0), 123);
  assert.strictEqual(res.success, true);
  console.log("PASS close window");
}

async function main() {
  await testInvalidHandleRejected();
  await testFailedFocusReportsFailure();
  await testSuccessfulFocus();
  await testListWindows();
  await testScreenshotNoImageData();
  await testSpawnArgsAndEnv();
  await testResolvesOnCloseNotExit();
  await testEncodedCommand();
  await testMoveMouse();
  await testClickMouse();
  await testDragMouse();
  await testTypeText();
  await testSendHotkey();
  await testCloseWindow();
  if (process.platform === "win32") {
    const res = await runPowerShell(LIST_SCRIPT, {});
    assert.strictEqual(res.exitCode, 0, res.stderr);
    const parsed = JSON.parse(res.stdout);
    assert.ok(Array.isArray(parsed));
    console.log("PASS real list script on Windows, windows:", parsed.length);
  } else {
    console.log("SKIP: real list script (Windows only)");
  }
  console.log("All phase 4b tests passed");
}

main().catch((e) => { console.error(e); process.exit(1); });
