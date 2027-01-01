export const APPROVAL_TIMEOUT_MS = 60000;
export const ALLOWED_APPS = new Set(["notepad", "calculator"]);

export type PermissionLevel = "read" | "controlled" | "sensitive";
export type Decision = "allow" | "deny";

export interface PermissionRequest {
  id: string;
  toolName: string;
  args: unknown;
}

export interface AuditEntry {
  time: number;
  tool: string;
  args: string;
  decision: Decision;
  result: string;
}

export function permissionLevel(toolName: string): PermissionLevel {
  if (toolName === "read_file" || toolName === "list_files") return "read";
  if (toolName === "open_application") return "sensitive";
  return "sensitive";
}

export function classifyTool(toolName: string): PermissionLevel {
  return permissionLevel(toolName);
}

export function checkAutomationEnabled(enabled: boolean, toolName: string): { allowed: boolean; reason?: string } {
  if (!enabled) return { allowed: false, reason: "Automation disabled" };
  return { allowed: true };
}

export function validateApp(app: string): { valid: boolean; error?: string } {
  if (!ALLOWED_APPS.has(app)) return { valid: false, error: `Unknown app: ${app}` };
  return { valid: true };
}

export function createAuditLog(): { append(entry: AuditEntry): void } {
  let entries: AuditEntry[] = [];
  return {
    append(entry) {
      entries.push(entry);
    },
  };
}

export function resolveRequest(
  requests: Map<string, PermissionRequest>,
  id: string,
  decision: Decision,
): boolean {
  if (!requests.has(id)) return false;
  requests.delete(id);
  return decision === "allow";
}

export function timedOut(requests: Map<string, PermissionRequest>, id: string, now: number, createdAt: Map<string, number>): boolean {
  const created = createdAt.get(id);
  if (created === undefined) return false;
  return now - created > APPROVAL_TIMEOUT_MS;
}
