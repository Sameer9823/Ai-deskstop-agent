import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultFs, gateTool, listFolder, MAX_FILE_BYTES, readTextFile, searchFiles } from "./src/shared/fileTools.ts";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "jarvis-5a-"));
const allowed = path.join(tmp, "allowed");
fs.mkdirSync(path.join(allowed, "sub"), { recursive: true });
fs.writeFileSync(path.join(allowed, "note.txt"), "hello world\nsecond line\n");
fs.writeFileSync(path.join(allowed, "sub", "deep.md"), "# Deep\nsearchable content here\n");
fs.writeFileSync(path.join(allowed, ".env"), "SECRET=1\n");
fs.writeFileSync(path.join(allowed, "id_rsa"), "PRIVATE KEY\n");
fs.writeFileSync(path.join(allowed, "big.bin"), "x".repeat(MAX_FILE_BYTES + 10));
fs.mkdirSync(path.join(tmp, "outside"), { recursive: true });
fs.writeFileSync(path.join(tmp, "outside", "secret.txt"), "outside content\n");

const roots = [allowed];
const results = [];
const test = async (name, fn) => {
  try {
    await fn();
    results.push(`PASS ${name}`);
  } catch (e) {
    results.push(`FAIL ${name}: ${e.message}`);
    process.exitCode = 1;
  }
};

const fsLike = defaultFs();

await test("list allowed folder", async () => {
  const r = await listFolder(allowed, roots, fsLike);
  assert.equal(r.success, true);
  assert.ok(r.entries.includes("note.txt"));
});

await test("list traversal rejected", async () => {
  const r = await listFolder(path.join(allowed, "..", "outside"), roots, fsLike);
  assert.equal(r.success, false);
  assert.ok(r.error);
});

await test("read outside root rejected", async () => {
  const r = await readTextFile(path.join(tmp, "outside", "secret.txt"), roots, fsLike);
  assert.equal(r.success, false);
  assert.equal(r.content, undefined);
});

await test("read .. traversal rejected", async () => {
  const r = await readTextFile(path.join(allowed, "..", "outside", "secret.txt"), roots, fsLike);
  assert.equal(r.success, false);
});

await test("UNC rejected", async () => {
  const r = await readTextFile("\\\\server\\share\\file.txt", roots, fsLike);
  assert.equal(r.success, false);
});

await test("blocked .env rejected and no content", async () => {
  const r = await readTextFile(path.join(allowed, ".env"), roots, fsLike);
  assert.equal(r.success, false);
  assert.equal(r.content, undefined);
});

await test("blocked private key rejected", async () => {
  const r = await readTextFile(path.join(allowed, "id_rsa"), roots, fsLike);
  assert.equal(r.success, false);
  assert.equal(r.content, undefined);
});

await test("size limit rejected", async () => {
  const r = await readTextFile(path.join(allowed, "big.bin"), roots, fsLike, MAX_FILE_BYTES);
  assert.equal(r.success, false);
});

await test("read allowed file works", async () => {
  const r = await readTextFile(path.join(allowed, "note.txt"), roots, fsLike);
  assert.equal(r.success, true);
  assert.ok(r.content.includes("hello world"));
});

await test("search finds match", async () => {
  const r = await searchFiles(allowed, "searchable", roots, fsLike, { maxResults: 10, maxDepth: 5, timeoutMs: 2000 });
  assert.equal(r.success, true);
  assert.ok(r.files.some((f) => f.endsWith("deep.md")));
});

await test("search max results enforced", async () => {
  const r = await searchFiles(allowed, "line", roots, fsLike, { maxResults: 1, maxDepth: 5, timeoutMs: 2000 });
  assert.equal(r.success, true);
  assert.ok(r.files.length <= 1);
});

await test("search respects time budget", async () => {
  const r = await searchFiles(allowed, "content", roots, fsLike, { maxResults: 100, maxDepth: 5, timeoutMs: 1 });
  assert.equal(r.success, true);
});

await test("symlink outside allowed rejected", async () => {
  let linkPath;
  try {
    linkPath = path.join(allowed, "link.txt");
    fs.symlinkSync(path.join(tmp, "outside", "secret.txt"), linkPath, "file");
  } catch {
    console.log("SKIP symlink (unsupported)");
    return;
  }
  const r = await readTextFile(linkPath, roots, fsLike);
  assert.equal(r.success, false);
});

await test("deny read returns no content", async () => {
  const denied = await gateTool("read_text_file", { path: path.join(allowed, "note.txt") }, async () => false, true);
  assert.equal(denied, false);
  const allow = await gateTool("read_text_file", { path: path.join(allowed, "note.txt") }, async () => true, true);
  assert.equal(allow, true);
  const allowed2 = await gateTool("list_folder", {}, async () => false, false);
  assert.equal(allowed2, true);
});

console.log(results.join("\n"));
if (process.exitCode) {
  console.log("Some phase 5a tests failed");
  process.exit(1);
}
console.log("All phase 5a tests passed");