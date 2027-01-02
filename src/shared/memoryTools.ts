import * as fs from "node:fs";
import * as path from "node:path";

export interface MemoryEntry {
  id: string;
  type: "fact" | "preference" | "project" | "note";
  content: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  disabled: boolean;
  conversationId?: string;
}

export interface MemorySearchResult {
  entry: MemoryEntry;
  score: number;
}

const MEMORY_DIR = path.join(process.env.APPDATA || "", "JARVIS", "memory");
const MEMORY_FILE = path.join(MEMORY_DIR, "memory.json");

function ensureMemoryDir(): void {
  if (!fs.existsSync(MEMORY_DIR)) {
    fs.mkdirSync(MEMORY_DIR, { recursive: true });
  }
}

function loadMemory(): MemoryEntry[] {
  ensureMemoryDir();
  if (!fs.existsSync(MEMORY_FILE)) return [];
  try {
    const data = fs.readFileSync(MEMORY_FILE, "utf-8");
    const parsed = JSON.parse(data);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveMemory(entries: MemoryEntry[]): void {
  ensureMemoryDir();
  fs.writeFileSync(MEMORY_FILE, JSON.stringify(entries, null, 2));
}

export function listMemory(): MemoryEntry[] {
  return loadMemory().filter((e) => !e.disabled);
}

export function listAllMemory(includeDisabled = false): MemoryEntry[] {
  const entries = loadMemory();
  return includeDisabled ? entries : entries.filter((e) => !e.disabled);
}

export function addMemory(entry: Omit<MemoryEntry, "id" | "createdAt" | "updatedAt">): MemoryEntry {
  const entries = loadMemory();
  const newEntry: MemoryEntry = {
    ...entry,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  entries.push(newEntry);
  saveMemory(entries);
  return newEntry;
}

export function updateMemory(id: string, updates: Partial<Omit<MemoryEntry, "id" | "createdAt">>): MemoryEntry | null {
  const entries = loadMemory();
  const idx = entries.findIndex((e) => e.id === id);
  if (idx === -1) return null;
  entries[idx] = { ...entries[idx], ...updates, updatedAt: Date.now() };
  saveMemory(entries);
  return entries[idx];
}

export function deleteMemory(id: string): boolean {
  const entries = loadMemory();
  const filtered = entries.filter((e) => e.id !== id);
  if (filtered.length === entries.length) return false;
  saveMemory(filtered);
  return true;
}

export function toggleMemoryDisabled(id: string, disabled: boolean): MemoryEntry | null {
  return updateMemory(id, { disabled });
}

export function searchMemory(query: string, limit = 10): MemorySearchResult[] {
  const entries = listMemory();
  const needle = query.toLowerCase();
  const results: MemorySearchResult[] = [];

  for (const entry of entries) {
    let score = 0;
    const content = entry.content.toLowerCase();
    const tagText = entry.tags.join(" ").toLowerCase();

    if (content.includes(needle)) score += 3;
    if (tagText.includes(needle)) score += 2;
    if (entry.type === "project") score += 1;

    if (score > 0) {
      results.push({ entry, score });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function getMemoryByType(type: MemoryEntry["type"]): MemoryEntry[] {
  return listMemory().filter((e) => e.type === type);
}

export function clearAllMemory(): void {
  saveMemory([]);
}

export function exportMemory(): string {
  const entries = loadMemory();
  return JSON.stringify(entries, null, 2);
}

export function importMemory(json: string): { success: boolean; count: number; error?: string } {
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return { success: false, count: 0, error: "Invalid format" };
    const valid = parsed.filter(
      (e): e is MemoryEntry =>
        typeof e === "object" &&
        e !== null &&
        typeof e.id === "string" &&
        typeof e.type === "string" &&
        typeof e.content === "string" &&
        Array.isArray(e.tags) &&
        typeof e.createdAt === "number" &&
        typeof e.updatedAt === "number" &&
        typeof e.disabled === "boolean"
    );
    saveMemory(valid);
    return { success: true, count: valid.length };
  } catch (e) {
    return { success: false, count: 0, error: e instanceof Error ? e.message : "Import failed" };
  }
}