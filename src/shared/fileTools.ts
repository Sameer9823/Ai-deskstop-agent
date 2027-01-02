import * as fs from "node:fs";
import * as path from "node:path";

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_RESULTS = 100;
export const MAX_SEARCH_DEPTH = 5;
export const SEARCH_TIMEOUT_MS = 5000;
export const MAX_WRITE_BYTES = 5 * 1024 * 1024;

export const BLOCKED_NAMES = [".env", ".env.local", ".env.production", "id_rsa", "id_ed25519", "credentials", "credentials.json", "secrets.json", ".npmrc", ".pypirc"];
export const BLOCKED_PATTERNS = [/\.env(\.|$)/i, /id_(rsa|ed25519|ecdsa)/i, /\.(pem|key|pfx|p12)$/i, /credentials(\.json)?$/i, /secrets?(\.json)?$/i, /\.npmrc$/i, /\.pypirc$/i];

export const TEXT_EXT = new Set([".txt", ".md", ".json", ".js", ".ts", ".tsx", ".jsx", ".css", ".html", ".py", ".java", ".c", ".cpp", ".rs", ".go", ".rb", ".sh", ".yaml", ".yml", ".sql", ".xml", ".csv", ".toml"]);

export const OFFICE_EXT = new Set([".pdf", ".docx", ".xlsx", ".pptx", ".doc", ".xls", ".ppt"]);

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
  readFileBuffer(p: string): Promise<Buffer>;
  stat(p: string): Promise<{ size: number }>;
  writeFile(p: string, content: string, encoding: "utf-8" | "base64"): Promise<void>;
  rename(oldPath: string, newPath: string): Promise<void>;
  mkdir(p: string, opts?: { recursive?: boolean }): Promise<string | void>;
}

export function defaultFs(): FsLike {
  return {
    realpath: (p) => fs.promises.realpath(p),
    readdir: (p, opts) => fs.promises.readdir(p, opts) as any,
    readFile: (p, enc) => fs.promises.readFile(p, enc),
    readFileBuffer: (p) => fs.promises.readFile(p),
    stat: (p) => fs.promises.stat(p),
    writeFile: (p, content, enc) => {
      if (enc === "base64") {
        return fs.promises.writeFile(p, Buffer.from(content, "base64"));
      }
      return fs.promises.writeFile(p, content, enc);
    },
    rename: (oldPath, newPath) => fs.promises.rename(oldPath, newPath),
    mkdir: (p, opts) => fs.promises.mkdir(p, opts),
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

export async function writeFile(
  rawPath: string,
  content: string,
  allowedRoots: string[],
  fs: FsLike,
  limitBytes = MAX_WRITE_BYTES,
): Promise<{ success: boolean; error?: string }> {
  if (content.length > limitBytes) return { success: false, error: "Content too large" };
  const r = await resolveAllowed(rawPath, allowedRoots, fs);
  if (!r.ok) return { success: false, error: r.error };
  if (isBlockedFile(r.path!)) return { success: false, error: "Blocked credential file" };
  try {
    const dir = path.dirname(r.path!);
    // Ensure directory exists
    await fs.mkdir(dir, { recursive: true }).catch(() => {});
    await fs.writeFile(r.path!, content, "utf-8");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Write failed" };
  }
}

export async function deleteToRecycleBin(
  rawPath: string,
  allowedRoots: string[],
  fs: FsLike,
): Promise<{ success: boolean; error?: string }> {
  const r = await resolveAllowed(rawPath, allowedRoots, fs);
  if (!r.ok) return { success: false, error: r.error };
  try {
    const { execSync } = await import("node:child_process");
    // Use PowerShell to move to recycle bin
    const psScript = `
      Add-Type -AssemblyName Microsoft.VisualBasic
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile(
        '${r.path!.replace(/'/g, "''")}',
        'OnlyErrorDialogs',
        'SendToRecycleBin'
      )
    `;
    execSync(`powershell -NoProfile -NonInteractive -Command "${psScript.replace(/\n/g, " ").trim()}"`, {
      stdio: "ignore",
      timeout: 10000,
    });
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Delete failed" };
  }
}

export async function renameFile(
  rawOldPath: string,
  rawNewPath: string,
  allowedRoots: string[],
  fs: FsLike,
): Promise<{ success: boolean; error?: string }> {
  const rOld = await resolveAllowed(rawOldPath, allowedRoots, fs);
  if (!rOld.ok) return { success: false, error: rOld.error };
  const rNew = await resolveAllowed(rawNewPath, allowedRoots, fs);
  if (!rNew.ok) return { success: false, error: rNew.error };
  if (isBlockedFile(rOld.path!)) return { success: false, error: "Blocked credential file" };
  try {
    await fs.rename(rOld.path!, rNew.path!);
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Rename failed" };
  }
}

export async function readOfficeFile(
  rawPath: string,
  allowedRoots: string[],
  fs: FsLike,
  limitBytes = MAX_FILE_BYTES,
): Promise<{ success: boolean; content?: string; error?: string }> {
  const r = await resolveAllowed(rawPath, allowedRoots, fs);
  if (!r.ok) return { success: false, error: r.error };
  const ext = path.extname(r.path!).toLowerCase();
  if (!OFFICE_EXT.has(ext)) return { success: false, error: "Unsupported file type" };
  if (isBlockedFile(r.path!)) return { success: false, error: "Blocked credential file" };
  try {
    const st = await fs.stat(r.path!);
    if (st.size > limitBytes) return { success: false, error: "File too large" };
    
    if (ext === ".pdf") {
      const pdfParseModule = await import("pdf-parse");
      const pdfParse = pdfParseModule.default as unknown as (buffer: Buffer) => Promise<{ text: string }>;
      const buffer = await fs.readFileBuffer(r.path!);
      const data = await pdfParse(buffer);
      return { success: true, content: data.text.slice(0, limitBytes) };
    } else if (ext === ".docx" || ext === ".doc") {
      const mammoth = (await import("mammoth")).default;
      const buffer = await fs.readFileBuffer(r.path!);
      const result = await mammoth.extractRawText({ buffer } as any);
      return { success: true, content: result.value.slice(0, limitBytes) };
    } else if (ext === ".xlsx" || ext === ".xls") {
      const XLSX = await import("xlsx");
      const buffer = await fs.readFileBuffer(r.path!);
      const workbook = XLSX.read(buffer, { type: "buffer" } as any);
      let content = "";
      workbook.SheetNames.forEach((sheetName) => {
        const sheet = workbook.Sheets[sheetName];
        content += `Sheet: ${sheetName}\n`;
        content += XLSX.utils.sheet_to_csv(sheet);
        content += "\n";
      });
      return { success: true, content: content.slice(0, limitBytes) };
    } else if (ext === ".pptx" || ext === ".ppt") {
      // PPTX text extraction using xlsx as fallback (limited)
      const XLSX = await import("xlsx");
      const buffer = await fs.readFileBuffer(r.path!);
      try {
        const workbook = XLSX.read(buffer, { type: "buffer" } as any);
        let content = "";
        workbook.SheetNames.forEach((sheetName) => {
          const sheet = workbook.Sheets[sheetName];
          content += `Slide: ${sheetName}\n`;
          content += XLSX.utils.sheet_to_csv(sheet);
          content += "\n";
        });
        return { success: true, content: content.slice(0, limitBytes) };
      } catch {
        return { success: false, error: "PPTX parsing not fully supported. Use .pptx file with text content." };
      }
    }
    return { success: false, error: "Unsupported file type" };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Read failed" };
  }
}

export async function createDocument(
  rawPath: string,
  content: string,
  allowedRoots: string[],
  fs: FsLike,
): Promise<{ success: boolean; error?: string }> {
  const ext = path.extname(rawPath).toLowerCase();
  if (!OFFICE_EXT.has(ext)) return { success: false, error: "Unsupported file type. Use .docx, .xlsx, or .pptx" };
  const r = await resolveAllowed(rawPath, allowedRoots, fs);
  if (!r.ok) return { success: false, error: r.error };
  if (isBlockedFile(r.path!)) return { success: false, error: "Blocked credential file" };
  try {
    if (ext === ".docx") {
      const { Document, Packer, Paragraph, TextRun } = await import("docx");
      const doc = new Document({
        sections: [{
          properties: {},
          children: content.split("\n").map((line) => new Paragraph({ children: [new TextRun(line)] })),
        }],
      });
      const buffer = await Packer.toBuffer(doc);
      await fs.writeFile(r.path!, buffer.toString("base64"), "base64");
      return { success: true };
    } else if (ext === ".xlsx") {
      const XLSX = await import("xlsx");
      const workbook = XLSX.utils.book_new();
      const rows = content.split("\n").map((line) => line.split(","));
      const sheet = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(workbook, sheet, "Sheet1");
      const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
      await fs.writeFile(r.path!, buffer.toString("base64"), "base64");
      return { success: true };
    } else if (ext === ".pptx") {
      const PptxGenJS = (await import("pptxgenjs")).default;
      const pres = new PptxGenJS();
      const lines = content.split("\n");
      lines.forEach((line) => {
        const slide = pres.addSlide();
        slide.addText(line, { x: 1, y: 1, fontSize: 18 });
      });
      // @ts-ignore - pptxgenjs types don't match actual API
      const buffer = await pres.write({ outputType: "base64" });
      await fs.writeFile(r.path!, String(buffer), "base64");
      return { success: true };
    }
    return { success: false, error: "Unsupported file type" };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Create failed" };
  }
}
