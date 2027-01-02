import { spawn, type SpawnOptions } from "node:child_process";

export function buildEncodedCommand(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

export function buildPowerShellArgs(script: string): string[] {
  return ["-NoProfile", "-NonInteractive", "-EncodedCommand", buildEncodedCommand(script)];
}

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export function runPowerShell(
  script: string,
  env: Record<string, string> = {},
  spawnFn: typeof spawn = spawn,
  timeoutMs = 10000,
): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawnFn("powershell.exe", buildPowerShellArgs(script), {
      shell: false,
      env: { ...process.env, ...env },
    } as SpawnOptions);
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve({ stdout, stderr, exitCode: 124 });
    }, timeoutMs);
    child.stdout?.on("data", (d) => { stdout += d.toString(); });
    child.stderr?.on("data", (d) => { stderr += d.toString(); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ stdout, stderr, exitCode: code ?? 0 }); });
    child.on("error", (e) => { clearTimeout(timer); resolve({ stdout, stderr: stderr + e.message, exitCode: 1 }); });
  });
}
