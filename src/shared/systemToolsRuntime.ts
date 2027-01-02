import { z } from "zod";
import { defineTool } from "samai-sdk";
import {
  getSystemSummary,
  getDiskInfo,
  getBatteryInfo,
  getNetworkInfo,
  getProcessList,
  listAlerts,
  addAlert,
  acknowledgeAlert,
  checkThresholds,
  listReminders,
  addReminder,
  completeReminder,
  deleteReminder,
  listBackgroundTasks,
  addBackgroundTask,
  updateBackgroundTask,
  cancelBackgroundTask,
} from "./systemTools";

export interface SystemToolDeps {
  isAutomationDisabled: () => boolean;
  getConversationId: () => string | undefined;
  requestApproval: (toolName: string, args: unknown, onId: (id: string) => void, message?: string) => Promise<boolean>;
  audit: (tool: string, action: string, decision: "allowed" | "denied" | "blocked", result: string) => void;
  getApprovalId: () => string | null;
  setApprovalId: (id: string | null) => void;
  postApprovalResult: (id: string | null, success: boolean, result: string) => void;
}

export function createSystemTools(deps: SystemToolDeps) {
  const getSystemSummaryTool = defineTool({
    name: "get_system_summary",
    description: "Get comprehensive system summary: CPU, memory, disk, battery, network, uptime, platform.",
    parameters: z.object({}),
    execute: async () => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const summary = getSystemSummary();
      return { success: true, summary };
    },
  });

  const getDiskInfoTool = defineTool({
    name: "get_disk_info",
    description: "Get disk usage information for all mounted volumes.",
    parameters: z.object({}),
    execute: async () => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const disks = getDiskInfo();
      return { success: true, disks };
    },
  });

  const getBatteryInfoTool = defineTool({
    name: "get_battery_info",
    description: "Get battery status (if available): percentage, charging state, time remaining.",
    parameters: z.object({}),
    execute: async () => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const battery = getBatteryInfo();
      return { success: true, battery };
    },
  });

  const getNetworkInfoTool = defineTool({
    name: "get_network_info",
    description: "Get network interface information: IPs, MAC, internal/external.",
    parameters: z.object({}),
    execute: async () => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const network = getNetworkInfo();
      return { success: true, network };
    },
  });

  const getProcessListTool = defineTool({
    name: "get_process_list",
    description: "Get top processes by memory usage (PID, name, CPU%, memory MB, status).",
    parameters: z.object({ limit: z.number().int().positive().max(100).default(50) }),
    execute: async ({ limit }: { limit?: number }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const processes = getProcessList().slice(0, limit);
      return { success: true, processes, count: processes.length };
    },
  });

  const listAlertsTool = defineTool({
    name: "list_alerts",
    description: "List system alerts (CPU, memory, disk, battery thresholds).",
    parameters: z.object({ includeAcknowledged: z.boolean().default(false) }),
    execute: async ({ includeAcknowledged }: { includeAcknowledged?: boolean }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const alerts = listAlerts().filter((a) => includeAcknowledged || !a.acknowledged);
      return { success: true, alerts, count: alerts.length };
    },
  });

  const acknowledgeAlertTool = defineTool({
    name: "acknowledge_alert",
    description: "Mark an alert as acknowledged.",
    parameters: z.object({ id: z.string() }),
    execute: async ({ id }: { id: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const success = acknowledgeAlert(id);
      return { success, error: success ? undefined : "Alert not found" };
    },
  });

  const checkThresholdsTool = defineTool({
    name: "check_system_thresholds",
    description: "Check system thresholds and generate alerts if exceeded.",
    parameters: z.object({}),
    execute: async () => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const alerts = await checkThresholds();
      return { success: true, alerts, count: alerts.length };
    },
  });

  const listRemindersTool = defineTool({
    name: "list_reminders",
    description: "List all reminders.",
    parameters: z.object({ includeCompleted: z.boolean().default(false) }),
    execute: async ({ includeCompleted }: { includeCompleted?: boolean }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const reminders = listReminders().filter((r) => includeCompleted || !r.completed);
      return { success: true, reminders, count: reminders.length };
    },
  });

  const addReminderTool = defineTool({
    name: "add_reminder",
    description: "Create a new reminder with optional repeat schedule.",
    parameters: z.object({
      title: z.string().max(200),
      description: z.string().max(1000).optional(),
      triggerAt: z.number().int().positive(),
      repeat: z.enum(["none", "daily", "weekly", "monthly"]).default("none"),
    }),
    execute: async ({ title, description, triggerAt, repeat }: { title: string; description?: string; triggerAt: number; repeat: "none" | "daily" | "weekly" | "monthly" }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("add_reminder", { title, triggerAt, repeat }, (id) => deps.setApprovalId(id), "Creating a reminder.");
      if (!ok) {
        deps.audit("add_reminder", title, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const reminder = addReminder({ title, description, triggerAt, repeat });
      deps.audit("add_reminder", reminder.id, "allowed", "Reminder created");
      deps.postApprovalResult(deps.getApprovalId(), true, "Reminder created");
      deps.setApprovalId(null);
      return { success: true, reminder };
    },
  });

  const completeReminderTool = defineTool({
    name: "complete_reminder",
    description: "Mark a reminder as completed.",
    parameters: z.object({ id: z.string() }),
    execute: async ({ id }: { id: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const success = completeReminder(id);
      return { success, error: success ? undefined : "Reminder not found" };
    },
  });

  const deleteReminderTool = defineTool({
    name: "delete_reminder",
    description: "Delete a reminder permanently.",
    parameters: z.object({ id: z.string() }),
    execute: async ({ id }: { id: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("delete_reminder", { id }, (id) => deps.setApprovalId(id), "Deleting a reminder.");
      if (!ok) {
        deps.audit("delete_reminder", id, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const success = deleteReminder(id);
      deps.audit("delete_reminder", id, success ? "allowed" : "blocked", success ? "Deleted" : "Not found");
      deps.postApprovalResult(deps.getApprovalId(), success, success ? "Deleted" : "Not found");
      deps.setApprovalId(null);
      return { success, error: success ? undefined : "Reminder not found" };
    },
  });

  const listBackgroundTasksTool = defineTool({
    name: "list_background_tasks",
    description: "List background tasks with status and progress.",
    parameters: z.object({}),
    execute: async () => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const tasks = listBackgroundTasks();
      return { success: true, tasks, count: tasks.length };
    },
  });

  const addBackgroundTaskTool = defineTool({
    name: "add_background_task",
    description: "Create a new background task (long-running job with progress/cancel support).",
    parameters: z.object({
      name: z.string().max(100),
      description: z.string().max(500).optional(),
    }),
    execute: async ({ name, description }: { name: string; description?: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("add_background_task", { name, description }, (id) => deps.setApprovalId(id), "Creating a background task.");
      if (!ok) {
        deps.audit("add_background_task", name, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const task = addBackgroundTask({ name, description });
      deps.audit("add_background_task", task.id, "allowed", "Task created");
      deps.postApprovalResult(deps.getApprovalId(), true, "Task created");
      deps.setApprovalId(null);
      return { success: true, task };
    },
  });

  const updateBackgroundTaskTool = defineTool({
    name: "update_background_task",
    description: "Update background task progress, status, or error.",
    parameters: z.object({
      id: z.string(),
      status: z.enum(["pending", "running", "completed", "failed", "cancelled"]).optional(),
      progress: z.number().int().min(0).max(100).optional(),
      error: z.string().optional(),
    }),
    execute: async ({ id, status, progress, error }: { id: string; status?: BackgroundTask["status"]; progress?: number; error?: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const task = updateBackgroundTask(id, { status, progress, error, completedAt: status === "completed" || status === "failed" || status === "cancelled" ? Date.now() : undefined });
      if (!task) return { success: false, error: "Task not found" };
      return { success: true, task };
    },
  });

  const cancelBackgroundTaskTool = defineTool({
    name: "cancel_background_task",
    description: "Cancel a running background task.",
    parameters: z.object({ id: z.string() }),
    execute: async ({ id }: { id: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("cancel_background_task", { id }, (id) => deps.setApprovalId(id), "Cancelling a background task.");
      if (!ok) {
        deps.audit("cancel_background_task", id, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const success = cancelBackgroundTask(id);
      deps.audit("cancel_background_task", id, success ? "allowed" : "blocked", success ? "Cancelled" : "Not found");
      deps.postApprovalResult(deps.getApprovalId(), success, success ? "Cancelled" : "Not found");
      deps.setApprovalId(null);
      return { success, error: success ? undefined : "Task not found" };
    },
  });

  return {
    getSystemSummaryTool,
    getDiskInfoTool,
    getBatteryInfoTool,
    getNetworkInfoTool,
    getProcessListTool,
    listAlertsTool,
    acknowledgeAlertTool,
    checkThresholdsTool,
    listRemindersTool,
    addReminderTool,
    completeReminderTool,
    deleteReminderTool,
    listBackgroundTasksTool,
    addBackgroundTaskTool,
    updateBackgroundTaskTool,
    cancelBackgroundTaskTool,
  };
}

interface BackgroundTask {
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