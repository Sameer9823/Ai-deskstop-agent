export type OrbState = "idle" | "processing" | "executing" | "error";

export type RuntimeStatus = "connected" | "connecting" | "disconnected" | "error";

export interface SystemMetrics {
  cpuPercent: number;
  ramUsedGB: number;
  ramTotalGB: number;
  networkUpKBps: number;
  networkDownKBps: number;
}

export interface Message {
  id: string;
  role: "user" | "assistant" | "error";
  content: string;
  timestamp: number;
}

export interface ToolActivity {
  id: string;
  name: string;
  status: "running" | "completed" | "failed";
  startTime: number;
  endTime?: number;
  error?: string;
}

export interface AgentState {
  currentAgent: string;
  currentTask: string;
  isActive: boolean;
}

export type Event =
  | { type: "text-delta"; textDelta: string }
  | { type: "tool-started"; toolName: string; toolCallId: string }
  | { type: "tool-completed"; toolName: string; toolCallId: string; isError: boolean; result?: unknown }
  | { type: "run-failed"; error: string }
  | { type: "idle" }
  | { type: "system-metrics"; metrics: SystemMetrics }
  | { type: "runtime-status"; status: RuntimeStatus };