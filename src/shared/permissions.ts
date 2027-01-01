export const APPROVAL_TIMEOUT_MS = 60000;
export const ALLOWED_APPS = new Set(["notepad", "calculator"]);
export const APP_EXECUTABLES: Record<string, string> = {
  notepad: "notepad.exe",
  calculator: "calc.exe",
};

export type PermissionLevel = "read" | "controlled" | "sensitive";
export type Decision = "allow" | "deny";

export interface PermissionRequest {
  id: string;
  toolName: string;
  args: unknown;
}

export function permissionLevel(toolName: string): PermissionLevel {
  if (toolName === "read_file" || toolName === "list_files") return "read";
  if (toolName === "open_application") return "sensitive";
  return "sensitive";
}

export function checkAutomationEnabled(enabled: boolean, toolName: string): { allowed: boolean; reason?: string } {
  if (!enabled) return { allowed: false, reason: "Automation disabled" };
  return { allowed: true };
}

export function validateApp(app: string): { valid: boolean; error?: string } {
  if (!ALLOWED_APPS.has(app)) return { valid: false, error: `Unknown app: ${app}` };
  return { valid: true };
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
