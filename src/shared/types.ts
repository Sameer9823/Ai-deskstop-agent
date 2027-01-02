export type OrbState = "idle" | "processing" | "executing" | "error" | "speaking";

export type RuntimeStatus = "connected" | "connecting" | "disconnected" | "error";

export interface SystemMetrics {
  cpuPercent: number;
  ramUsedGB: number;
  ramTotalGB: number;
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
  | { type: "text-delta"; textDelta: string; conversationId?: string }
  | { type: "tool-started"; toolName: string; toolCallId: string; conversationId?: string }
  | { type: "tool-completed"; toolName: string; toolCallId: string; isError: boolean; result?: unknown; conversationId?: string }
  | { type: "run-failed"; error: string; conversationId?: string }
  | { type: "idle"; conversationId?: string }
  | { type: "system-metrics"; metrics: SystemMetrics; conversationId?: string }
  | { type: "runtime-status"; status: RuntimeStatus; conversationId?: string }
  | { type: "approval-request"; id: string; toolName: string; args: unknown; message?: string }
  | { type: "approval-closed"; id: string; decision: "allow" | "deny" | "timeout" | "cancelled" }
  | { type: "screenshot-preview"; imageBase64: string };