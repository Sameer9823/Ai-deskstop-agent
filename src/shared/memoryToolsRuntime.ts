import { z } from "zod";
import { defineTool } from "samai-sdk";
import {
  listMemory,
  listAllMemory,
  addMemory,
  updateMemory,
  deleteMemory,
  toggleMemoryDisabled,
  searchMemory,
  getMemoryByType,
  exportMemory,
  importMemory,
} from "./memoryTools";

export interface MemoryToolDeps {
  isAutomationDisabled: () => boolean;
  getConversationId: () => string | undefined;
  requestApproval: (toolName: string, args: unknown, onId: (id: string) => void, message?: string) => Promise<boolean>;
  audit: (tool: string, action: string, decision: "allowed" | "denied" | "blocked", result: string) => void;
  getApprovalId: () => string | null;
  setApprovalId: (id: string | null) => void;
  postApprovalResult: (id: string | null, success: boolean, result: string) => void;
}

export function createMemoryTools(deps: MemoryToolDeps) {
  const listMemoryTool = defineTool({
    name: "list_memory",
    description: "List all memory entries (facts, preferences, project notes). Supports filtering by type and disabled status.",
    parameters: z.object({
      type: z.enum(["fact", "preference", "project", "note"]).optional(),
      includeDisabled: z.boolean().default(false),
    }),
    execute: async ({ type, includeDisabled }: { type?: MemoryEntry["type"]; includeDisabled?: boolean }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      let entries = includeDisabled ? listAllMemory(true) : listMemory();
      if (type) entries = entries.filter((e) => e.type === type);
      return { success: true, entries, count: entries.length };
    },
  });

  const searchMemoryTool = defineTool({
    name: "search_memory",
    description: "Search memory entries by content or tags. Returns ranked results.",
    parameters: z.object({ query: z.string(), limit: z.number().int().positive().max(50).default(10) }),
    execute: async ({ query, limit }: { query: string; limit?: number }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("search_memory", { query }, (id) => deps.setApprovalId(id), "Searching memory content.");
      if (!ok) {
        deps.audit("search_memory", query, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const results = searchMemory(query, limit);
      const summary = `${results.length} results`;
      deps.audit("search_memory", query, "allowed", summary);
      deps.postApprovalResult(deps.getApprovalId(), true, summary);
      deps.setApprovalId(null);
      return { success: true, results, count: results.length };
    },
  });

  const addMemoryTool = defineTool({
    name: "add_memory",
    description: "Add a new memory entry (fact, preference, project note, or general note).",
    parameters: z.object({
      type: z.enum(["fact", "preference", "project", "note"]),
      content: z.string().max(10000),
      tags: z.array(z.string()).max(20).default([]),
      conversationId: z.string().optional(),
    }),
    execute: async ({ type, content, tags, conversationId }: { type: MemoryEntry["type"]; content: string; tags: string[]; conversationId?: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("add_memory", { type, content: content.slice(0, 100) + "...", tags }, (id) => deps.setApprovalId(id), "Adding a memory entry.");
      if (!ok) {
        deps.audit("add_memory", type, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const entry = addMemory({ type, content, tags, disabled: false, conversationId });
      deps.audit("add_memory", entry.id, "allowed", "Memory added");
      deps.postApprovalResult(deps.getApprovalId(), true, "Memory added");
      deps.setApprovalId(null);
      return { success: true, entry };
    },
  });

  const updateMemoryTool = defineTool({
    name: "update_memory",
    description: "Update an existing memory entry's content, tags, or type.",
    parameters: z.object({
      id: z.string(),
      content: z.string().max(10000).optional(),
      tags: z.array(z.string()).max(20).optional(),
      type: z.enum(["fact", "preference", "project", "note"]).optional(),
    }),
    execute: async ({ id, content, tags, type }: { id: string; content?: string; tags?: string[]; type?: MemoryEntry["type"] }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("update_memory", { id, content: content?.slice(0, 100) + "...", tags, type }, (id) => deps.setApprovalId(id), "Updating a memory entry.");
      if (!ok) {
        deps.audit("update_memory", id, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const entry = updateMemory(id, { content, tags, type });
      if (!entry) {
        deps.audit("update_memory", id, "blocked", "Not found");
        deps.postApprovalResult(deps.getApprovalId(), false, "Not found");
        deps.setApprovalId(null);
        return { success: false, error: "Memory entry not found" };
      }
      deps.audit("update_memory", id, "allowed", "Memory updated");
      deps.postApprovalResult(deps.getApprovalId(), true, "Memory updated");
      deps.setApprovalId(null);
      return { success: true, entry };
    },
  });

  const deleteMemoryTool = defineTool({
    name: "delete_memory",
    description: "Permanently delete a memory entry.",
    parameters: z.object({ id: z.string() }),
    execute: async ({ id }: { id: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("delete_memory", { id }, (id) => deps.setApprovalId(id), "Permanently deleting a memory entry.");
      if (!ok) {
        deps.audit("delete_memory", id, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const success = deleteMemory(id);
      deps.audit("delete_memory", id, success ? "allowed" : "blocked", success ? "Memory deleted" : "Not found");
      deps.postApprovalResult(deps.getApprovalId(), success, success ? "Memory deleted" : "Not found");
      deps.setApprovalId(null);
      return { success, error: success ? undefined : "Memory entry not found" };
    },
  });

  const toggleMemoryTool = defineTool({
    name: "toggle_memory",
    description: "Enable or disable a memory entry (disabled entries are hidden from normal listing but preserved).",
    parameters: z.object({ id: z.string(), disabled: z.boolean() }),
    execute: async ({ id, disabled }: { id: string; disabled: boolean }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("toggle_memory", { id, disabled }, (id) => deps.setApprovalId(id), `${disabled ? "Disabling" : "Enabling"} a memory entry.`);
      if (!ok) {
        deps.audit("toggle_memory", id, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const entry = toggleMemoryDisabled(id, disabled);
      if (!entry) {
        deps.audit("toggle_memory", id, "blocked", "Not found");
        deps.postApprovalResult(deps.getApprovalId(), false, "Not found");
        deps.setApprovalId(null);
        return { success: false, error: "Memory entry not found" };
      }
      deps.audit("toggle_memory", id, "allowed", disabled ? "Memory disabled" : "Memory enabled");
      deps.postApprovalResult(deps.getApprovalId(), true, disabled ? "Memory disabled" : "Memory enabled");
      deps.setApprovalId(null);
      return { success: true, entry };
    },
  });

  const exportMemoryTool = defineTool({
    name: "export_memory",
    description: "Export all memory entries as JSON.",
    parameters: z.object({}),
    execute: async () => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const json = exportMemory();
      return { success: true, json, bytes: Buffer.byteLength(json, "utf-8") };
    },
  });

  const importMemoryTool = defineTool({
    name: "import_memory",
    description: "Import memory entries from JSON. Merges with existing memory.",
    parameters: z.object({ json: z.string() }),
    execute: async ({ json }: { json: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("import_memory", { bytes: Buffer.byteLength(json, "utf-8") }, (id) => deps.setApprovalId(id), "Importing memory entries from JSON.");
      if (!ok) {
        deps.audit("import_memory", "import", "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const result = importMemory(json);
      deps.audit("import_memory", "import", result.success ? "allowed" : "blocked", result.success ? `${result.count} entries imported` : (result.error ?? "failed"));
      deps.postApprovalResult(deps.getApprovalId(), result.success, result.success ? `${result.count} entries imported` : (result.error ?? "failed"));
      deps.setApprovalId(null);
      return result;
    },
  });

  return {
    listMemoryTool,
    searchMemoryTool,
    addMemoryTool,
    updateMemoryTool,
    deleteMemoryTool,
    toggleMemoryTool,
    exportMemoryTool,
    importMemoryTool,
  };
}

interface MemoryEntry {
  id: string;
  type: "fact" | "preference" | "project" | "note";
  content: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  disabled: boolean;
  conversationId?: string;
}