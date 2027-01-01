export interface WindowInfo {
  id: number | string;
  title: string;
  isFocused?: boolean;
}

export interface ProcessRunner {
  run(script: string, args: string[]): Promise<{ stdout: string; exitCode: number }>;
}

const LIST_PS_SCRIPT = "Write-Output '{\"success\":true}'";

// Fixed PowerShell script text used to enumerate windows. Never built from input.
export const LIST_SCRIPT = `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;using System.Collections.Generic;using System.Text;public class WE{[DllImport("user32.dll")]public static extern bool EnumWindows(EnumWindowsProc lp,IntPtr l);public delegate bool EnumWindowsProc(IntPtr h,IntPtr l);[DllImport("user32.dll")]public static extern int GetWindowText(IntPtr h,StringBuilder s,int m);[DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);public static List<long> H=new List<long>();public static List<string> T=new List<string>();public static bool Cb(IntPtr h,IntPtr l){if(!IsWindowVisible(h))return true;var sb=new StringBuilder(256);GetWindowText(h,sb,256);var t=sb.ToString();if(t.Length>0){H.Add(h.ToInt64());T.Add(t);}return true;}}'; [WE]::EnumWindows([WE+EnumWindowsProc]{param($h,$l)[WE]::Cb($h,$l)},[IntPtr]::Zero)|Out-Null; $r=@(); for($i=0;$i -lt [WE]::H.Count;$i++){$r+=@{handle=[WE]::H[$i];title=[WE]::T[$i]}}; $r | ConvertTo-Json -Compress`;

export const SWITCH_SCRIPT = `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class WS{[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();}'; $target=[IntPtr]::new([long]$args[0]); [WS]::SetForegroundWindow($target)|Out-Null; Start-Sleep -Milliseconds 100; $fg=[WS]::GetForegroundWindow(); if($fg.ToInt64() -eq $target.ToInt64()){'{"success":true}'}else{'{"success":false}'}`;

export function isValidHandle(handle: unknown, validHandles: Set<string>): boolean {
  if (typeof handle !== "number" && typeof handle !== "string") return false;
  const n = Number(handle);
  if (!Number.isInteger(n) || n <= 0) return false;
  return validHandles.has(String(n));
}

export async function listWindows(runner: ProcessRunner): Promise<{ success: boolean; windows: WindowInfo[]; error?: string }> {
  const { stdout, exitCode } = await runner.run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", LIST_SCRIPT]);
  if (exitCode !== 0) return { success: false, windows: [], error: "list failed" };
  try {
    const parsed = JSON.parse(stdout.trim() || "[]");
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    return { success: true, windows: arr.map((w: any) => ({ id: w.handle, title: w.title })) };
  } catch {
    return { success: false, windows: [], error: "parse failed" };
  }
}

export async function switchWindow(handle: unknown, validHandles: Set<string>, runner: ProcessRunner): Promise<{ success: boolean; result?: string; error?: string }> {
  if (!isValidHandle(handle, validHandles)) return { success: false, error: "Invalid handle" };
  const { stdout, exitCode } = await runner.run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", SWITCH_SCRIPT, String(handle)]);
  if (exitCode !== 0) return { success: false, error: "switch failed" };
  try {
    const parsed = JSON.parse(stdout.trim());
    if (parsed.success) return { success: true, result: "Window brought to front" };
    return { success: false, error: "Failed to bring to front" };
  } catch {
    return { success: false, error: "parse failed" };
  }
}

export function screenshotResult(width: number, height: number): { success: boolean; width: number; height: number; status: string } {
  return { success: true, width, height, status: "captured" };
}