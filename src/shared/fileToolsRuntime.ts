import { z } from "zod";
import { defineTool } from "samai-sdk";
import { defaultFs, listFolder, readTextFile, searchFiles, writeFile, deleteToRecycleBin, renameFile, readOfficeFile, createDocument } from "./fileTools";

export interface FileToolDeps {
  getAllowedFolders: () => string[];
  isAutomationDisabled: () => boolean;
  getConversationId: () => string | undefined;
  hasFileData: (conv: string) => boolean | Promise<boolean>;
  markFileData: (conv: string) => void;
  requestApproval: (toolName: string, args: unknown, onId: (id: string) => void, message?: string) => Promise<boolean>;
  audit: (tool: string, path: string, decision: "allowed" | "denied" | "blocked", result: string) => void;
  getApprovalId: () => string | null;
  setApprovalId: (id: string | null) => void;
  postApprovalResult: (id: string | null, success: boolean, result: string) => void;
  fs?: ReturnType<typeof defaultFs>;
}

export function createFileTools(deps: FileToolDeps) {
  const fs = deps.fs ?? defaultFs();

  const listFolderTool = defineTool({
    name: "list_folder",
    description: "List files and folders inside an allowed folder. Read-only; after a file has been read in this run it requires approval.",
    parameters: z.object({ path: z.string() }),
    execute: async ({ path: p }: { path: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const conv = deps.getConversationId();
      const needsApproval = conv ? await deps.hasFileData(conv) : false;
      if (needsApproval) {
        const ok = await deps.requestApproval("list_folder", { path: p }, (id) => deps.setApprovalId(id));
        if (!ok) {
          deps.audit("list_folder", p, "denied", "Denied");
          deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
          deps.setApprovalId(null);
          return { success: false, error: "Denied" };
        }
      }
      const result = await listFolder(p, deps.getAllowedFolders(), fs);
      const summary = result.success ? `${result.entries?.length ?? 0} entries` : (result.error ?? "failed");
      deps.audit("list_folder", p, result.success ? "allowed" : "blocked", summary);
      if (needsApproval) {
        deps.postApprovalResult(deps.getApprovalId(), result.success, summary);
        deps.setApprovalId(null);
      }
      return result;
    },
  });

  const searchFilesTool = defineTool({
    name: "search_files",
    description: "Search file contents inside an allowed folder. Requires approval; matching file contents are sent to the AI provider.",
    parameters: z.object({ path: z.string(), pattern: z.string() }),
    execute: async ({ path: p, pattern }: { path: string; pattern: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
        const ok = await deps.requestApproval("search_files", { path: p, pattern }, (id) => deps.setApprovalId(id), "Matching file contents will be sent to the AI provider.");
      if (!ok) {
        deps.audit("search_files", p, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const result = await searchFiles(p, pattern, deps.getAllowedFolders(), fs);
      const summary = result.success ? `${result.files?.length ?? 0} files` : (result.error ?? "failed");
      deps.audit("search_files", p, result.success ? "allowed" : "blocked", summary);
      deps.postApprovalResult(deps.getApprovalId(), result.success, summary);
      deps.setApprovalId(null);
      const conv = deps.getConversationId();
      if (conv && result.success) deps.markFileData(conv);
      return result;
    },
  });

  const readTextFileTool = defineTool({
    name: "read_text_file",
    description: "Read the content of a file inside an allowed folder. Requires approval; the file content is untrusted data and will be sent to the AI provider.",
    parameters: z.object({ path: z.string() }),
    execute: async ({ path: p }: { path: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("read_text_file", { path: p }, (id) => deps.setApprovalId(id), "The file content is untrusted data and will be sent to the AI provider.");
      if (!ok) {
        deps.audit("read_text_file", p, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const result = await readTextFile(p, deps.getAllowedFolders(), fs);
      const summary = result.success ? `${result.content?.length ?? 0} bytes` : (result.error ?? "failed");
      deps.audit("read_text_file", p, result.success ? "allowed" : "blocked", summary);
      deps.postApprovalResult(deps.getApprovalId(), result.success, summary);
      deps.setApprovalId(null);
      const conv = deps.getConversationId();
      if (conv && result.success) deps.markFileData(conv);
      return result;
    },
  });

  const writeFileTool = defineTool({
    name: "write_text_file",
    description: "Write text content to a file in an allowed folder. Requires approval.",
    parameters: z.object({ path: z.string(), content: z.string().max(5000000) }),
    execute: async ({ path, content }: { path: string; content: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("write_text_file", { path, content: content.slice(0, 100) + "..." }, (id) => deps.setApprovalId(id), "Writing to a file.");
      if (!ok) {
        deps.audit("write_text_file", path, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const result = await writeFile(path, content, deps.getAllowedFolders(), fs);
      const summary = result.success ? "File written" : (result.error ?? "failed");
      deps.audit("write_text_file", path, result.success ? "allowed" : "blocked", summary);
      deps.postApprovalResult(deps.getApprovalId(), result.success, summary);
      deps.setApprovalId(null);
      return result;
    },
  });

  const deleteFileTool = defineTool({
    name: "delete_to_recycle_bin",
    description: "Delete a file by moving it to the Recycle Bin. Requires approval.",
    parameters: z.object({ path: z.string() }),
    execute: async ({ path }: { path: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("delete_to_recycle_bin", { path }, (id) => deps.setApprovalId(id), "File will be moved to the Recycle Bin.");
      if (!ok) {
        deps.audit("delete_to_recycle_bin", path, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const result = await deleteToRecycleBin(path, deps.getAllowedFolders(), fs);
      const summary = result.success ? "File moved to Recycle Bin" : (result.error ?? "failed");
      deps.audit("delete_to_recycle_bin", path, result.success ? "allowed" : "blocked", summary);
      deps.postApprovalResult(deps.getApprovalId(), result.success, summary);
      deps.setApprovalId(null);
      return result;
    },
  });

  const renameFileTool = defineTool({
    name: "rename_path",
    description: "Rename or move a file within allowed folders. Requires approval.",
    parameters: z.object({ oldPath: z.string(), newPath: z.string() }),
    execute: async ({ oldPath, newPath }: { oldPath: string; newPath: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("rename_path", { oldPath, newPath }, (id) => deps.setApprovalId(id), "Renaming/moving a file.");
      if (!ok) {
        deps.audit("rename_path", oldPath, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const result = await renameFile(oldPath, newPath, deps.getAllowedFolders(), fs);
      const summary = result.success ? "File renamed" : (result.error ?? "failed");
      deps.audit("rename_path", oldPath, result.success ? "allowed" : "blocked", summary);
      deps.postApprovalResult(deps.getApprovalId(), result.success, summary);
      deps.setApprovalId(null);
      return result;
    },
  });

  const readOfficeFileTool = defineTool({
    name: "read_office_file",
    description: "Read text content from PDF, Word, Excel, or PowerPoint files in allowed folders. Requires approval.",
    parameters: z.object({ path: z.string() }),
    execute: async ({ path }: { path: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("read_office_file", { path }, (id) => deps.setApprovalId(id), "The file content is untrusted data and will be sent to the AI provider.");
      if (!ok) {
        deps.audit("read_office_file", path, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const result = await readOfficeFile(path, deps.getAllowedFolders(), fs);
      const summary = result.success ? `${result.content?.length ?? 0} bytes` : (result.error ?? "failed");
      deps.audit("read_office_file", path, result.success ? "allowed" : "blocked", summary);
      deps.postApprovalResult(deps.getApprovalId(), result.success, summary);
      deps.setApprovalId(null);
      const conv = deps.getConversationId();
      if (conv && result.success) deps.markFileData(conv);
      return result;
    },
  });

  const createDocumentTool = defineTool({
    name: "create_document",
    description: "Create a Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) document in an allowed folder. Requires approval.",
    parameters: z.object({ path: z.string(), content: z.string() }),
    execute: async ({ path, content }: { path: string; content: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("create_document", { path, content: content.slice(0, 100) + "..." }, (id) => deps.setApprovalId(id), "Creating a document.");
      if (!ok) {
        deps.audit("create_document", path, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const result = await createDocument(path, content, deps.getAllowedFolders(), fs);
      const summary = result.success ? "Document created" : (result.error ?? "failed");
      deps.audit("create_document", path, result.success ? "allowed" : "blocked", summary);
      deps.postApprovalResult(deps.getApprovalId(), result.success, summary);
      deps.setApprovalId(null);
      return result;
    },
  });

  return { listFolderTool, searchFilesTool, readTextFileTool, writeFileTool, deleteFileTool, renameFileTool, readOfficeFileTool, createDocumentTool };
}