import { ALLOWED_APPS, APP_EXECUTABLES, checkAutomationEnabled } from "./permissions.ts";

export interface ChildLike {
  on(event: "spawn" | "error", cb: (err?: NodeJS.ErrnoException) => void): void;
}

export type SpawnFn = (exe: string, args: string[], opts: any) => ChildLike;

export function openAppExecutable(app: string, spawn: SpawnFn): Promise<{ success: boolean; result?: string; error?: string }> {
  if (!ALLOWED_APPS.has(app)) return Promise.resolve({ success: false, error: `Unknown app: ${app}` });
  const exe = APP_EXECUTABLES[app];
  return new Promise((resolve) => {
    let spawned = false;
    let child: ChildLike;
    try {
      child = spawn(exe, [], { detached: true, stdio: "ignore" });
    } catch (e) {
      resolve({ success: false, error: e instanceof Error ? e.message : "Failed to start" });
      return;
    }
    child.on("spawn", () => {
      spawned = true;
      resolve({ success: true, result: `Started ${app}` });
    });
    child.on("error", (err) => {
      if (!spawned) resolve({ success: false, error: `Failed to start ${app}: ${err?.message ?? "unknown"}` });
    });
  });
}

export async function runOpenApp(
  app: string,
  approved: boolean,
  automationEnabled: boolean,
  spawn: SpawnFn,
): Promise<{ success: boolean; result?: string; error?: string }> {
  if (!approved) return { success: false, error: "denied" };
  const chk = checkAutomationEnabled(automationEnabled, app);
  if (!chk.allowed) return { success: false, error: chk.reason ?? "Automation disabled" };
  return openAppExecutable(app, spawn);
}
