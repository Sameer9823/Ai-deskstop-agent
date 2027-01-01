import { spawn } from "node:child_process";

export function runPowerShell(script: string, args: string[] = []): Promise<{ stdout: string; exitCode: number }> {
  return new Promise((resolve) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script, ...args], { shell: false });
    let stdout = "";
    child.stdout.on("data", (d) => { stdout += d.toString(); });
    child.stderr.on("data", () => {});
    child.on("exit", (code) => resolve({ stdout, exitCode: code ?? 0 }));
    child.on("error", () => resolve({ stdout, exitCode: 1 }));
  });
}
