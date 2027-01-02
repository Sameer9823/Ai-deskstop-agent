import * as os from "node:os";
import * as fs from "node:fs";
import { execSync } from "node:child_process";

export interface DiskInfo {
  mount: string;
  totalGB: number;
  freeGB: number;
  usedGB: number;
  usagePercent: number;
}

export interface BatteryInfo {
  hasBattery: boolean;
  percent?: number;
  charging?: boolean;
  timeRemainingMinutes?: number;
}

export interface NetworkInfo {
  interfaces: Array<{
    name: string;
    ipv4: string;
    ipv6: string;
    mac: string;
    internal: boolean;
    bytesReceived: number;
    bytesSent: number;
  }>;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  cpuPercent: number;
  memoryMB: number;
  status: string;
}

export interface SystemAlert {
  id: string;
  type: "cpu" | "memory" | "disk" | "battery" | "custom";
  severity: "info" | "warning" | "critical";
  message: string;
  value: number;
  threshold: number;
  createdAt: number;
  acknowledged: boolean;
}

export interface Reminder {
  id: string;
  title: string;
  description?: string;
  triggerAt: number;
  repeat?: "none" | "daily" | "weekly" | "monthly";
  createdAt: number;
  completed: boolean;
}

export interface BackgroundTask {
  id: string;
  name: string;
  description?: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  progress: number;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  error?: string;
  cancelToken?: AbortController;
}

const ALERTS_DIR = process.env.APPDATA ? path.join(process.env.APPDATA, "JARVIS", "alerts") : "";
const REMINDERS_DIR = process.env.APPDATA ? path.join(process.env.APPDATA, "JARVIS", "reminders") : "";
const TASKS_DIR = process.env.APPDATA ? path.join(process.env.APPDATA, "JARVIS", "tasks") : "";

import * as path from "node:path";

function ensureDir(dir: string): void {
  if (dir && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getStoragePath(subdir: string, filename: string): string {
  const base = process.env.APPDATA ? path.join(process.env.APPDATA, "JARVIS", subdir) : "";
  ensureDir(base);
  return path.join(base, filename);
}

export function getDiskInfo(): DiskInfo[] {
  const results: DiskInfo[] = [];
  try {
    if (process.platform === "win32") {
      const output = execSync("wmic logicaldisk get size,freespace,caption /format:csv", { encoding: "utf-8" });
      const lines = output.trim().split("\n").slice(1);
      for (const line of lines) {
        const [, caption, freeSpace, size] = line.split(",");
        if (caption && size) {
          const total = parseInt(size, 10);
          const free = parseInt(freeSpace, 10);
          const used = total - free;
          results.push({
            mount: caption.trim(),
            totalGB: total / 2 ** 30,
            freeGB: free / 2 ** 30,
            usedGB: used / 2 ** 30,
            usagePercent: (used / total) * 100,
          });
        }
      }
    } else {
      const output = execSync("df -k", { encoding: "utf-8" });
      const lines = output.trim().split("\n").slice(1);
      for (const line of lines) {
        const parts = line.split(/\s+/);
        if (parts.length >= 6) {
          const total = parseInt(parts[1], 10) * 1024;
          const used = parseInt(parts[2], 10) * 1024;
          const free = parseInt(parts[3], 10) * 1024;
          results.push({
            mount: parts[5],
            totalGB: total / 2 ** 30,
            freeGB: free / 2 ** 30,
            usedGB: used / 2 ** 30,
            usagePercent: (used / total) * 100,
          });
        }
      }
    }
  } catch {}
  return results;
}

export function getBatteryInfo(): BatteryInfo {
  try {
    if (process.platform === "win32") {
      const output = execSync("wmic path Win32_Battery get EstimatedChargeRemaining,BatteryStatus /format:csv", { encoding: "utf-8", timeout: 5000 });
      const lines = output.trim().split("\n").slice(1);
      for (const line of lines) {
        const [, estimatedCharge, batteryStatus] = line.split(",");
        if (estimatedCharge !== undefined) {
          const percent = parseInt(estimatedCharge.trim(), 10);
          const status = parseInt(batteryStatus.trim(), 10);
          return {
            hasBattery: true,
            percent: isNaN(percent) ? undefined : percent,
            charging: status === 2, // 2 = charging
            timeRemainingMinutes: undefined,
          };
        }
      }
    } else if (fs.existsSync("/sys/class/power_supply/BAT0")) {
      const capacity = fs.readFileSync("/sys/class/power_supply/BAT0/capacity", "utf-8").trim();
      const status = fs.readFileSync("/sys/class/power_supply/BAT0/status", "utf-8").trim();
      const percent = parseInt(capacity, 10);
      return {
        hasBattery: true,
        percent: isNaN(percent) ? undefined : percent,
        charging: status === "Charging",
        timeRemainingMinutes: undefined,
      };
    }
  } catch {}
  return { hasBattery: false };
}

export function getNetworkInfo(): NetworkInfo {
  const interfaces: NetworkInfo["interfaces"] = [];
  try {
    const nets = os.networkInterfaces();
    for (const [name, addrs] of Object.entries(nets)) {
      if (!addrs) continue;
      let ipv4 = "";
      let ipv6 = "";
      let mac = "";
      for (const addr of addrs) {
        if (addr.family === "IPv4" && !ipv4) ipv4 = addr.address;
        if (addr.family === "IPv6" && !ipv6) ipv6 = addr.address;
        if (addr.mac && !mac) mac = addr.mac;
      }
      interfaces.push({
        name,
        ipv4,
        ipv6,
        mac,
        internal: addrs.some((a) => a.internal),
        bytesReceived: 0, // Would need platform-specific tracking
        bytesSent: 0,
      });
    }
  } catch {}
  return { interfaces };
}

export function getProcessList(): ProcessInfo[] {
  const processes: ProcessInfo[] = [];
  try {
    if (process.platform === "win32") {
      const output = execSync("wmic process get ProcessId,Name,WorkingSetSize,Status /format:csv", { encoding: "utf-8", timeout: 10000 });
      const lines = output.trim().split("\n").slice(1);
      for (const line of lines) {
        const [, name, pid, workingSet, status] = line.split(",");
        if (pid && name) {
          processes.push({
            pid: parseInt(pid.trim(), 10),
            name: name.trim(),
            cpuPercent: 0, // Would need sampling
            memoryMB: parseInt(workingSet?.trim() || "0", 10) / 2 ** 20,
            status: status?.trim() || "Unknown",
          });
        }
      }
    } else {
      const output = execSync("ps aux", { encoding: "utf-8" });
      const lines = output.trim().split("\n").slice(1);
      for (const line of lines) {
        const parts = line.split(/\s+/);
        if (parts.length >= 11) {
          processes.push({
            pid: parseInt(parts[1], 10),
            name: parts[10],
            cpuPercent: parseFloat(parts[2]),
            memoryMB: parseFloat(parts[5]) / 1024,
            status: parts[7],
          });
        }
      }
    }
  } catch {}
  return processes.sort((a, b) => b.memoryMB - a.memoryMB).slice(0, 50);
}

export function getSystemSummary(): {
  cpu: { percent: number; cores: number; model: string };
  memory: { totalGB: number; freeGB: number; usedGB: number; usagePercent: number };
  disk: DiskInfo[];
  battery: BatteryInfo;
  network: NetworkInfo;
  uptime: number;
  platform: string;
  hostname: string;
} {
  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;

  return {
    cpu: {
      percent: 0, // Updated by periodic sampling
      cores: cpus.length,
      model: cpus[0]?.model || "Unknown",
    },
    memory: {
      totalGB: totalMem / 2 ** 30,
      freeGB: freeMem / 2 ** 30,
      usedGB: usedMem / 2 ** 30,
      usagePercent: (usedMem / totalMem) * 100,
    },
    disk: getDiskInfo(),
    battery: getBatteryInfo(),
    network: getNetworkInfo(),
    uptime: os.uptime(),
    platform: os.platform(),
    hostname: os.hostname(),
  };
}

// Alerts
export function listAlerts(): SystemAlert[] {
  const file = getStoragePath("alerts", "alerts.json");
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) as SystemAlert[];
  } catch {
    return [];
  }
}

export function addAlert(alert: Omit<SystemAlert, "id" | "createdAt" | "acknowledged">): SystemAlert {
  const alerts = listAlerts();
  const newAlert: SystemAlert = {
    ...alert,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    acknowledged: false,
  };
  alerts.push(newAlert);
  const file = getStoragePath("alerts", "alerts.json");
  fs.writeFileSync(file, JSON.stringify(alerts, null, 2));
  return newAlert;
}

export function acknowledgeAlert(id: string): boolean {
  const alerts = listAlerts();
  const idx = alerts.findIndex((a) => a.id === id);
  if (idx === -1) return false;
  alerts[idx].acknowledged = true;
  const file = getStoragePath("alerts", "alerts.json");
  fs.writeFileSync(file, JSON.stringify(alerts, null, 2));
  return true;
}

export async function checkThresholds(): Promise<SystemAlert[]> {
  const summary = getSystemSummary();
  const newAlerts: SystemAlert[] = [];

  if (summary.memory.usagePercent > 90) {
    newAlerts.push(await addAlert({ type: "memory", severity: "critical", message: `Memory usage critical: ${summary.memory.usagePercent.toFixed(1)}%`, value: summary.memory.usagePercent, threshold: 90 }));
  } else if (summary.memory.usagePercent > 75) {
    newAlerts.push(await addAlert({ type: "memory", severity: "warning", message: `Memory usage high: ${summary.memory.usagePercent.toFixed(1)}%`, value: summary.memory.usagePercent, threshold: 75 }));
  }

  for (const disk of summary.disk) {
    if (disk.usagePercent > 95) {
      newAlerts.push(await addAlert({ type: "disk", severity: "critical", message: `Disk ${disk.mount} critical: ${disk.usagePercent.toFixed(1)}%`, value: disk.usagePercent, threshold: 95 }));
    } else if (disk.usagePercent > 85) {
      newAlerts.push(await addAlert({ type: "disk", severity: "warning", message: `Disk ${disk.mount} high: ${disk.usagePercent.toFixed(1)}%`, value: disk.usagePercent, threshold: 85 }));
    }
  }

  if (summary.battery.hasBattery && summary.battery.percent !== undefined && summary.battery.percent < 15 && !summary.battery.charging) {
    newAlerts.push(await addAlert({ type: "battery", severity: "critical", message: `Battery low: ${summary.battery.percent}%`, value: summary.battery.percent, threshold: 15 }));
  } else if (summary.battery.hasBattery && summary.battery.percent !== undefined && summary.battery.percent < 30 && !summary.battery.charging) {
    newAlerts.push(await addAlert({ type: "battery", severity: "warning", message: `Battery low: ${summary.battery.percent}%`, value: summary.battery.percent, threshold: 30 }));
  }

  return newAlerts;
}

// Reminders
export function listReminders(): Reminder[] {
  const file = getStoragePath("reminders", "reminders.json");
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) as Reminder[];
  } catch {
    return [];
  }
}

export function addReminder(reminder: Omit<Reminder, "id" | "createdAt" | "completed">): Reminder {
  const reminders = listReminders();
  const newReminder: Reminder = {
    ...reminder,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    completed: false,
  };
  reminders.push(newReminder);
  const file = getStoragePath("reminders", "reminders.json");
  fs.writeFileSync(file, JSON.stringify(reminders, null, 2));
  return newReminder;
}

export function completeReminder(id: string): boolean {
  const reminders = listReminders();
  const idx = reminders.findIndex((r) => r.id === id);
  if (idx === -1) return false;
  reminders[idx].completed = true;
  const file = getStoragePath("reminders", "reminders.json");
  fs.writeFileSync(file, JSON.stringify(reminders, null, 2));
  return true;
}

export function deleteReminder(id: string): boolean {
  const reminders = listReminders();
  const filtered = reminders.filter((r) => r.id !== id);
  if (filtered.length === reminders.length) return false;
  const file = getStoragePath("reminders", "reminders.json");
  fs.writeFileSync(file, JSON.stringify(filtered, null, 2));
  return true;
}

// Background Tasks
export function listBackgroundTasks(): BackgroundTask[] {
  const file = getStoragePath("tasks", "tasks.json");
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) as BackgroundTask[];
  } catch {
    return [];
  }
}

export function addBackgroundTask(task: Omit<BackgroundTask, "id" | "createdAt" | "status" | "progress">): BackgroundTask {
  const tasks = listBackgroundTasks();
  const newTask: BackgroundTask = {
    ...task,
    id: crypto.randomUUID(),
    status: "pending",
    progress: 0,
    createdAt: Date.now(),
    cancelToken: new AbortController(),
  };
  tasks.push(newTask);
  const file = getStoragePath("tasks", "tasks.json");
  fs.writeFileSync(file, JSON.stringify(tasks, null, 2));
  return newTask;
}

export function updateBackgroundTask(id: string, updates: Partial<BackgroundTask>): BackgroundTask | null {
  const tasks = listBackgroundTasks();
  const idx = tasks.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  tasks[idx] = { ...tasks[idx], ...updates };
  const file = getStoragePath("tasks", "tasks.json");
  fs.writeFileSync(file, JSON.stringify(tasks, null, 2));
  return tasks[idx];
}

export function cancelBackgroundTask(id: string): boolean {
  const tasks = listBackgroundTasks();
  const idx = tasks.findIndex((t) => t.id === id);
  if (idx === -1) return false;
  if (tasks[idx].cancelToken) {
    tasks[idx].cancelToken.abort();
  }
  tasks[idx].status = "cancelled";
  tasks[idx].completedAt = Date.now();
  const file = getStoragePath("tasks", "tasks.json");
  fs.writeFileSync(file, JSON.stringify(tasks, null, 2));
  return true;
}