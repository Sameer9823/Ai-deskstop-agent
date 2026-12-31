// Smoke test: runs the built runtime with a fake parent port.
import assert from "node:assert";
const sent = []; let handler;
process.parentPort = { on: (_, f) => (handler = f), postMessage: (m) => sent.push(m) };
process.argv[2] = "/tmp/jarvis-test";
delete process.env.JARVIS_MODEL;
await import("./dist-electron/runtime.js");
await handler({ data: { type: "ask", text: "hi" } });
assert.match(sent[0].error, /JARVIS_MODEL/);
assert.equal(sent.at(-1).type, "idle");
console.log("ok");
