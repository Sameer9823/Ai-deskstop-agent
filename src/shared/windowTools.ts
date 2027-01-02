export interface WindowInfo {
  id: number | string;
  title: string;
  isFocused?: boolean;
}

export interface ProcessRunner {
  run(script: string, env: Record<string, string>): Promise<{ stdout: string; stderr: string; exitCode: number }>;
}

export const ALLOWED_COMMANDS = new Set([
  "dir", "ls", "cd", "pwd", "echo", "type", "cat", "copy", "cp", "move", "mv",
  "del", "rm", "mkdir", "md", "rmdir", "rd", "find", "grep", "where", "which",
  "git", "npm", "node", "python", "python3", "pip", "dotnet", "cargo", "go",
  "java", "javac", "mvn", "gradle", "make", "cmake", "docker", "kubectl",
  "powershell", "pwsh", "cmd", "cmd.exe", "exit", "cls", "clear",
]);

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

// Mouse/Keyboard control scripts
export const MOUSE_MOVE_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class Mouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint cButtons, uint dwExtraInfo);
}
'@
$targetX = [int]$env:JARVIS_MOUSE_X
$targetY = [int]$env:JARVIS_MOUSE_Y
[Mouse]::SetCursorPos($targetX, $targetY)
'{"success":true}'`;

export const MOUSE_CLICK_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class Mouse {
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint cButtons, uint dwExtraInfo);
}
'@
$button = $env:JARVIS_MOUSE_BUTTON
$flags = @{
  "left" = 0x0002
  "right" = 0x0008
  "middle" = 0x0020
}
$down = $flags[$button]
$up = $down * 2
[Mouse]::mouse_event($down, 0, 0, 0, 0)
Start-Sleep -Milliseconds 50
[Mouse]::mouse_event($up, 0, 0, 0, 0)
'{"success":true}'`;

export const MOUSE_DRAG_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class Mouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint cButtons, uint dwExtraInfo);
}
'@
$startX = [int]$env:JARVIS_DRAG_START_X
$startY = [int]$env:JARVIS_DRAG_START_Y
$endX = [int]$env:JARVIS_DRAG_END_X
$endY = [int]$env:JARVIS_DRAG_END_Y
$duration = [int]$env:JARVIS_DRAG_DURATION_MS
[Mouse]::SetCursorPos($startX, $startY)
Start-Sleep -Milliseconds 50
[Mouse]::mouse_event(0x0002, 0, 0, 0, 0)  // left down
Start-Sleep -Milliseconds 50
$steps = 10
for ($i = 1; $i -le $steps; $i++) {
  $x = $startX + [int](($endX - $startX) * $i / $steps)
  $y = $startY + [int](($endY - $startY) * $i / $steps)
  [Mouse]::SetCursorPos($x, $y)
  Start-Sleep -Milliseconds ($duration / $steps)
}
[Mouse]::mouse_event(0x0004, 0, 0, 0, 0)  // left up
'{"success":true}'`;

export const KEYBOARD_TYPE_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class Keyboard {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, uint dwExtraInfo);
  [DllImport("user32.dll")] public static extern short VkKeyScan(char ch);
}
'@
$text = $env:JARVIS_TYPE_TEXT
$delay = [int]$env:JARVIS_TYPE_DELAY_MS
foreach ($char in $text.ToCharArray()) {
  $vk = [Keyboard]::VkKeyScan($char)
  if ($vk -eq -1) { continue }
  $key = $vk -band 0xFF
  $shift = ($vk -band 0x100) -ne 0
  if ($shift) { [Keyboard]::keybd_event(0x10, 0, 0, 0) }  // Shift down
  [Keyboard]::keybd_event($key, 0, 0, 0)  // Key down
  Start-Sleep -Milliseconds 10
  [Keyboard]::keybd_event($key, 0, 2, 0)  // Key up
  if ($shift) { [Keyboard]::keybd_event(0x10, 0, 2, 0) }  // Shift up
  Start-Sleep -Milliseconds $delay
}
'{"success":true}'`;

export const KEYBOARD_HOTKEY_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class Keyboard {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, uint dwExtraInfo);
}
'@
$keys = ($env:JARVIS_HOTKEY_KEYS -split ',').Trim()
$delay = [int]$env:JARVIS_HOTKEY_DELAY_MS
foreach ($key in $keys) {
  $vk = [int]$key
  [Keyboard]::keybd_event($vk, 0, 0, 0)
  Start-Sleep -Milliseconds 10
}
Start-Sleep -Milliseconds $delay
for ($i = $keys.Count - 1; $i -ge 0; $i--) {
  $vk = [int]$keys[$i]
  [Keyboard]::keybd_event($vk, 0, 2, 0)
  Start-Sleep -Milliseconds 10
}
'{"success":true}'`;

export const CLOSE_WINDOW_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class Win {
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
}
'@
$target = [IntPtr]::new([long]$env:JARVIS_HWND)
$WM_CLOSE = 0x0010
[Win]::PostMessage($target, $WM_CLOSE, [IntPtr]::Zero, [IntPtr]::Zero)
Start-Sleep -Milliseconds 500
'{"success":true}'`;

// Mouse move function
export async function moveMouse(
  runner: ProcessRunner,
  x: number,
  y: number,
): Promise<{ success: boolean; error?: string }> {
  const { stdout, stderr, exitCode } = await runner.run(MOUSE_MOVE_SCRIPT, { JARVIS_MOUSE_X: String(x), JARVIS_MOUSE_Y: String(y) });
  if (exitCode !== 0) return { success: false, error: `move failed: ${(stderr || "exit " + exitCode).slice(0, 120)}` };
  const parsed = parseJson<{ success: boolean }>(stdout);
  if (!parsed) return { success: false, error: "parse failed" };
  return { success: true };
}

// Mouse click function
export async function clickMouse(
  runner: ProcessRunner,
  button: "left" | "right" | "middle" = "left",
): Promise<{ success: boolean; error?: string }> {
  const { stdout, stderr, exitCode } = await runner.run(MOUSE_CLICK_SCRIPT, { JARVIS_MOUSE_BUTTON: button });
  if (exitCode !== 0) return { success: false, error: `click failed: ${(stderr || "exit " + exitCode).slice(0, 120)}` };
  const parsed = parseJson<{ success: boolean }>(stdout);
  if (!parsed) return { success: false, error: "parse failed" };
  return { success: true };
}

// Mouse drag function
export async function dragMouse(
  runner: ProcessRunner,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  durationMs: number = 500,
): Promise<{ success: boolean; error?: string }> {
  const { stdout, stderr, exitCode } = await runner.run(MOUSE_DRAG_SCRIPT, {
    JARVIS_DRAG_START_X: String(startX),
    JARVIS_DRAG_START_Y: String(startY),
    JARVIS_DRAG_END_X: String(endX),
    JARVIS_DRAG_END_Y: String(endY),
    JARVIS_DRAG_DURATION_MS: String(durationMs),
  });
  if (exitCode !== 0) return { success: false, error: `drag failed: ${(stderr || "exit " + exitCode).slice(0, 120)}` };
  const parsed = parseJson<{ success: boolean }>(stdout);
  if (!parsed) return { success: false, error: "parse failed" };
  return { success: true };
}

// Keyboard type function
export async function typeText(
  runner: ProcessRunner,
  text: string,
  delayMs: number = 20,
): Promise<{ success: boolean; error?: string }> {
  const { stdout, stderr, exitCode } = await runner.run(KEYBOARD_TYPE_SCRIPT, {
    JARVIS_TYPE_TEXT: text,
    JARVIS_TYPE_DELAY_MS: String(delayMs),
  });
  if (exitCode !== 0) return { success: false, error: `type failed: ${(stderr || "exit " + exitCode).slice(0, 120)}` };
  const parsed = parseJson<{ success: boolean }>(stdout);
  if (!parsed) return { success: false, error: "parse failed" };
  return { success: true };
}

// Keyboard hotkey function (e.g., Ctrl+S, Alt+F4)
export async function sendHotkey(
  runner: ProcessRunner,
  keys: number[],
  delayMs: number = 50,
): Promise<{ success: boolean; error?: string }> {
  const { stdout, stderr, exitCode } = await runner.run(KEYBOARD_HOTKEY_SCRIPT, {
    JARVIS_HOTKEY_KEYS: keys.join(","),
    JARVIS_HOTKEY_DELAY_MS: String(delayMs),
  });
  if (exitCode !== 0) return { success: false, error: `hotkey failed: ${(stderr || "exit " + exitCode).slice(0, 120)}` };
  const parsed = parseJson<{ success: boolean }>(stdout);
  if (!parsed) return { success: false, error: "parse failed" };
  return { success: true };
}

// Close window function
export async function closeWindow(
  runner: ProcessRunner,
  handle: number | string,
): Promise<{ success: boolean; error?: string }> {
  if (!isValidHandle(handle, new Set([String(handle)]))) return { success: false, error: "Invalid handle" };
  const { stdout, stderr, exitCode } = await runner.run(CLOSE_WINDOW_SCRIPT, { JARVIS_HWND: String(handle) });
  if (exitCode !== 0) return { success: false, error: `close failed: ${(stderr || "exit " + exitCode).slice(0, 120)}` };
  const parsed = parseJson<{ success: boolean }>(stdout);
  if (!parsed) return { success: false, error: "parse failed" };
  return { success: true };
}

// Terminal execution script
export const TERMINAL_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$command = $env:JARVIS_TERMINAL_CMD
$cwd = $env:JARVIS_TERMINAL_CWD

$allowed = @('dir', 'ls', 'cd', 'pwd', 'echo', 'type', 'cat', 'copy', 'cp', 'move', 'mv',
  'del', 'rm', 'mkdir', 'md', 'rmdir', 'rd', 'find', 'grep', 'where', 'which',
  'git', 'npm', 'node', 'python', 'python3', 'pip', 'dotnet', 'cargo', 'go',
  'java', 'javac', 'mvn', 'gradle', 'make', 'cmake', 'docker', 'kubectl',
  'powershell', 'pwsh', 'cmd', 'cmd.exe', 'exit', 'cls', 'clear')

$parts = $command -split ' ', 2
$exe = $parts[0].ToLower()
if ($allowed -notcontains $exe) {
  '{"success":false,"error":"Command not allowed: ' + $exe + '"}'
  exit 1
}

try {
  $process = New-Object System.Diagnostics.Process
  $process.StartInfo.FileName = "cmd.exe"
  $process.StartInfo.Arguments = "/c " + $command
  $process.StartInfo.WorkingDirectory = $cwd
  $process.StartInfo.RedirectStandardOutput = $true
  $process.StartInfo.RedirectStandardError = $true
  $process.StartInfo.UseShellExecute = $false
  $process.StartInfo.CreateNoWindow = $true
  $process.Start() | Out-Null
  $stdout = $process.StandardOutput.ReadToEnd()
  $stderr = $process.StandardError.ReadToEnd()
  $process.WaitForExit()
  $result = @{ success=$true; stdout=$stdout; stderr=$stderr; exitCode=$process.ExitCode }
  $result | ConvertTo-Json -Compress
} catch {
  '{"success":false,"error":"' + $_.Exception.Message.replace('"','\"') + '"}'
}
`;

// Terminal execute function
export async function executeTerminal(
  runner: ProcessRunner,
  command: string,
  cwd?: string,
): Promise<{ success: boolean; stdout?: string; stderr?: string; exitCode?: number; error?: string }> {
  // Validate command against allowlist
  const parts = command.trim().split(/\s+/);
  const exe = parts[0]?.toLowerCase();
  if (!exe || !ALLOWED_COMMANDS.has(exe)) {
    return { success: false, error: `Command not allowed: ${exe}` };
  }

  const { stdout, stderr, exitCode } = await runner.run(TERMINAL_SCRIPT, {
    JARVIS_TERMINAL_CMD: command,
    JARVIS_TERMINAL_CWD: cwd || process.cwd(),
  });

  if (exitCode !== 0) {
    return { success: false, error: `terminal failed: ${(stderr || "exit " + exitCode).slice(0, 120)}` };
  }

  const parsed = parseJson<{ success: boolean; stdout: string; stderr: string; exitCode: number; error?: string }>(stdout);
  if (!parsed) return { success: false, error: "parse failed" };
  if (!parsed.success) return { success: false, error: parsed.error };
  return { success: true, stdout: parsed.stdout, stderr: parsed.stderr, exitCode: parsed.exitCode };
}
