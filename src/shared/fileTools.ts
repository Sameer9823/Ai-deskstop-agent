import * as fs from "node:fs";
import * as path from "node:path";

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_RESULTS = 100;
export const MAX_SEARCH_DEPTH = 5;
export const SEARCH_TIMEOUT_MS = 5000;

export const BLOCKED_NAMES = [".env", ".env.local", ".env.production", "id_rsa", "id_ed25519", "credentials", "credentials.json", "secrets.json", ".npmrc", ".pypirc"];
export const BLOCKED_PATTERNS = [/\.env(\.|$)/i, /id_(rsa|ed25519|ecdsa)/i, /\.(pem|key|pfx|p12)$/i, /credentials(\.json)?$/i, /secrets?(\.json)?$/i, /\.npmrc$/i, /\.pypirc$/i];

export function isBlockedFile(filePath: string): boolean {
  const base = path.basename(filePath).toLowerCase();
  if (BLOCKED_NAMES.some((n) => base === n.toLowerCase())) return true;
  return BLOCKED_PATTERNS.some((re) => re.test(filePath.toLowerCase()));
}

export function isWithin(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return false;
  return true;
}

export interface FsLike {
  realpath(p: string): Promise<string>;
  readdir(p: string, opts: { withFileTypes: true }): Promise<{ name: string; isDirectory(): boolean; isFile(): boolean; isSymbolicLink(): boolean }[]>;
  readFile(p: string, encoding: "utf-8"): Promise<string>;
  stat(p: string): Promise<{ size: number }>;
}

export function defaultFs(): FsLike {
  return {
    realpath: (p) => fs.promises.realpath(p),
    readdir: (p, opts) => fs.promises.readdir(p, opts) as any,
    readFile: (p, enc) => fs.promises.readFile(p, enc),
    stat: (p) => fs.promises.stat(p),
  };
}

export interface ResolveResult {
  ok: boolean;
  path?: string;
  error?: string;
}

export async function resolveAllowed(
  rawPath: string,
  allowedRoots: string[],
  fs: FsLike,
): Promise<ResolveResult> {
  if (!allowedRoots || allowedRoots.length === 0) return { ok: false, error: "No allowed folders configured" };
  if (!rawPath || typeof rawPath !== "string") return { ok: false, error: "Invalid path" };
  if (rawPath.startsWith("\\\\") || rawPath.startsWith("//")) return { ok: false, error: "UNC paths not allowed" };
  // Reject any ".." segment before resolution
  const segments = rawPath.split(/[\\/]/);
  if (segments.some((s) => s === "..")) return { ok: false, error: "Path traversal not allowed" };
  let abs: string;
  try {
    abs = path.isAbsolute(rawPath) ? path.normalize(rawPath) : path.resolve(allowedRoots[0], rawPath);
  } catch {
    return { ok: false, error: "Invalid path" };
  }
  let real: string;
  try {
    real = await fs.realpath(abs);
  } catch {
    return { ok: false, error: "Path does not exist" };
  }
  // Reject symlinks/junctions in the resolved path (realpath resolves them; if the raw itself was a link we still accept the real target as long as it's inside)
  for (const root of allowedRoots) {
    let realRoot: string;
    try {
      realRoot = await fs.realpath(root);
    } catch {
      continue;
    }
    if (isWithin(realRoot, real)) return { ok: true, path: real };
  }
  return { ok: false, error: "Outside allowed folders" };
}

export async function readTextFile(
  rawPath: string,
  allowedRoots: string[],
  fs: FsLike,
  limitBytes = MAX_FILE_BYTES,
): Promise<{ success: boolean; content?: string; error?: string; truncated?: boolean }> {
  const r = await resolveAllowed(rawPath, allowedRoots, fs);
  if (!r.ok) return { success: false, error: r.error };
  if (isBlockedFile(r.path!)) return { success: false, error: "Blocked credential file" };
  try {
    const st = await fs.stat(r.path!);
    if (st.size > limitBytes) return { success: false, error: "File too large" };
    const content = await fs.readFile(r.path!, "utf-8");
    return { success: true, content, truncated: content.length >= limitBytes };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Read failed" };
  }
}

export async function listFolder(
  rawPath: string,
  allowedRoots: string[],
  fs: FsLike,
  limit = 100,
): Promise<{ success: boolean; entries?: string[]; error?: string }> {
  const r = await resolveAllowed(rawPath, allowedRoots, fs);
  if (!r.ok) return { success: false, error: r.error };
  if (isBlockedFile(r.path!)) return { success: false, error: "Blocked credential file" };
  try {
    const entries = await fs.readdir(r.path!, { withFileTypes: true });
    return { success: true, entries: entries.slice(0, limit).map((e) => (e.isDirectory() ? e.name + "/" : e.name)) };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "List failed" };
  }
}

const TEXT_EXT = new Set([".txt", ".md", ".json", ".js", ".ts", ".tsx", ".jsx", ".css", ".html", ".py", ".java", ".c", ".cpp", ".rs", ".go", ".rb", ".sh", ".yaml", ".yml", ".sql", ".xml", ".csv", ".toml"]);

export async function searchFiles(
  rootRaw: string,
  pattern: string,
  allowedRoots: string[],
  fs: FsLike,
  opts: { maxResults?: number; maxDepth?: number; timeoutMs?: number } = {},
): Promise<{ success: boolean; files?: string[]; error?: string }> {
  const root = await resolveAllowed(rootRaw, allowedRoots, fs);
  if (!root.ok) return { success: false, error: root.error };
  if (isBlockedFile(root.path!)) return { success: false, error: "Blocked credential file" };
  const maxResults = opts.maxResults ?? MAX_RESULTS;
  const maxDepth = opts.maxDepth ?? MAX_SEARCH_DEPTH;
  const timeoutMs = opts.timeoutMs ?? SEARCH_TIMEOUT_MS;
  if (typeof pattern !== "string" || pattern.length === 0) return { success: false, error: "Empty search text" };
  // Plain literal substring, case-insensitive. Not a user/model regex.
  const needle = pattern.toLowerCase();
  const results: string[] = [];
  const start = Date.now();
  async function walk(dir: string, depth: number): Promise<void> {
    if (results.length >= maxResults || depth > maxDepth) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (results.length >= maxResults) return;
      if (Date.now() - start > timeoutMs) return;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        await walk(full, depth + 1);
        continue;
      }
      if (!e.isFile()) continue;
      if (!TEXT_EXT.has(path.extname(e.name).toLowerCase())) continue;
      if (isBlockedFile(full)) continue;
      try {
        const st = await fs.stat(full);
        if (st.size > MAX_FILE_BYTES) continue; // skip files over 2 MB
        const content = await fs.readFile(full, "utf-8");
        if (content.toLowerCase().includes(needle)) results.push(full);
      } catch {}
      if (Date.now() - start > timeoutMs) return;
    }
  }
  await walk(root.path!, 0);
  return { success: true, files: results };
}

export async function gateTool(
  _toolName: string,
  _args: unknown,
  approve: () => Promise<boolean>,
  fileReadInRun: boolean,
): Promise<boolean> {
  if (!fileReadInRun) return true;
  return approve();
}
