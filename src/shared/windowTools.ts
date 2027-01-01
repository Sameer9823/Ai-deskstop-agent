export interface WindowInfo {
  id: number | string;
  title: string;
  isFocused?: boolean;
}

export interface ProcessRunner {
  run(script: string, env: Record<string, string>): Promise<{ stdout: string; stderr: string; exitCode: number }>;
}

// Fixed script text, never built from input. EnumWindows callback is inside the C# type.
export const LIST_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class WE {
  public delegate bool EnumWindowsProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lp, IntPtr lParam);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  public static List<IntPtr> Handles = new List<IntPtr>();
  public static List<string> Titles = new List<string>();
  public static bool Callback(IntPtr h, IntPtr l) {
    if (!IsWindowVisible(h)) return true;
    var sb = new StringBuilder(256);
    GetWindowText(h, sb, 256);
    var t = sb.ToString();
    if (t.Length > 0) { Handles.Add(h); Titles.Add(t); }
    return true;
  }
  public static string Enumerate() {
    Handles.Clear(); Titles.Clear();
    EnumWindows(Callback, IntPtr.Zero);
    var sb = new StringBuilder();
    for (int i = 0; i < Handles.Count; i++) {
      if (i > 0) sb.Append((char)10);
      sb.Append(Handles[i].ToInt64()).Append((char)9).Append(Titles[i]);
    }
    return sb.ToString();
  }
}
'@
$raw = [WE]::Enumerate()
$result = @()
foreach($line in ($raw -split [char]10)){ if($line.Trim()){ $parts = $line -split [char]9,2; $result += [pscustomobject]@{handle=[long]$parts[0]; title=$parts[1]} } }
ConvertTo-Json -InputObject $result -Compress`;

export const SWITCH_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class WS {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
'@
$target = [IntPtr]::new([long]$env:JARVIS_HWND)
[WS]::SetForegroundWindow($target) | Out-Null
Start-Sleep -Milliseconds 100
$fg = [WS]::GetForegroundWindow()
if ($fg.ToInt64() -eq $target.ToInt64()) { '{"success":true}' } else { '{"success":false}' }`;

export function isValidHandle(handle: unknown, validHandles: Set<string>): boolean {
  if (typeof handle !== "number" && typeof handle !== "string") return false;
  const n = Number(handle);
  if (!Number.isInteger(n) || n <= 0) return false;
  return validHandles.has(String(n));
}

function parseJson<T>(stdout: string): T | null {
  try {
    const trimmed = stdout.trim();
    if (!trimmed) return null;
    return JSON.parse(trimmed) as T;
  } catch {
    return null;
  }
}

export async function listWindows(runner: ProcessRunner): Promise<{ success: boolean; windows: WindowInfo[]; error?: string }> {
  const { stdout, stderr, exitCode } = await runner.run(LIST_SCRIPT, {});
  if (exitCode !== 0) return { success: false, windows: [], error: `list failed: ${(stderr || "exit " + exitCode).slice(0, 120)}` };
  const parsed = parseJson<Array<{ handle: number; title: string }>>(stdout);
  if (!parsed) return { success: false, windows: [], error: "parse failed" };
  return { success: true, windows: parsed.map((w) => ({ id: w.handle, title: w.title })) };
}

export async function switchWindow(
  handle: unknown,
  validHandles: Set<string>,
  runner: ProcessRunner,
): Promise<{ success: boolean; result?: string; error?: string }> {
  if (!isValidHandle(handle, validHandles)) return { success: false, error: "Invalid handle" };
  const { stdout, stderr, exitCode } = await runner.run(SWITCH_SCRIPT, { JARVIS_HWND: String(handle) });
  if (exitCode !== 0) return { success: false, error: `switch failed: ${(stderr || "exit " + exitCode).slice(0, 120)}` };
  const parsed = parseJson<{ success: boolean }>(stdout);
  if (!parsed) return { success: false, error: "parse failed" };
  if (parsed.success) return { success: true, result: "Window brought to front" };
  return { success: false, error: "Failed to bring to front" };
}

export function screenshotResult(width: number, height: number): { success: boolean; width: number; height: number; status: string } {
  return { success: true, width, height, status: "captured" };
}
