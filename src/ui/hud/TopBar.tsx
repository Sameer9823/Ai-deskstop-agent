import { Cpu, HardDrive, Network, Mic, Wifi, WifiOff } from "lucide-react";
import { cn } from "@/shared/utils";
import type { SystemMetrics } from "@/shared/types";

interface TopBarProps {
  runtimeStatus: "connected" | "connecting" | "disconnected" | "error";
  systemMetrics: SystemMetrics | null;
  voiceStatus: "idle" | "recording" | "transcribing" | "speaking";
}

export function TopBar({ runtimeStatus, systemMetrics, voiceStatus }: TopBarProps) {
  const now = new Date();
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const date = now.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });

  const statusConfig = {
    connected: { color: "text-success", icon: <Wifi className="h-3 w-3" />, label: "Connected" },
    connecting: { color: "text-warning", icon: <WifiOff className="h-3 w-3 animate-spin" />, label: "Connecting" },
    disconnected: { color: "text-muted", icon: <WifiOff className="h-3 w-3" />, label: "Disconnected" },
    error: { color: "text-error", icon: <WifiOff className="h-3 w-3" />, label: "Error" },
  }[runtimeStatus];

  const voiceConfig = {
    idle: { color: "text-muted", icon: <Mic className="h-3 w-3" />, label: "Voice idle" },
    recording: { color: "text-primary", icon: <Mic className="h-3 w-3 animate-pulse" />, label: "Recording" },
    transcribing: { color: "text-warning", icon: <Mic className="h-3 w-3 animate-spin" />, label: "Transcribing" },
    speaking: { color: "text-success", icon: <Mic className="h-3 w-3" />, label: "Speaking" },
  }[voiceStatus];

  return (
    <header className="col-start-1 col-end-4 row-start-1 flex h-16 items-center justify-between border-b border-border bg-surface/80 backdrop-blur-sm px-4">
      {/* Left: Logo card + Time/Date */}
      <div className="flex items-center gap-4">
        {/* Logo card */}
        <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-gradient-to-r from-primary/10 to-secondary/5 px-4 py-2 glow-card">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-secondary">
            <svg className="h-5 w-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2a10 10 0 0 0-10 10c0 4.9 3.5 9 8 9.5V21l3-3 3 3v-1.5c4.5-.5 8-4.6 8-9.5a10 10 0 0 0-10-10z" />
            </svg>
          </div>
          <div>
            <p className="font-semibold text-text text-sm">JARVIS</p>
            <p className="text-[10px] text-muted uppercase tracking-wider">AI Desktop Assistant</p>
          </div>
        </div>

        {/* Time/Date pill */}
        <div className="hidden md:flex flex-col items-center gap-0.5 rounded-xl border border-border bg-raised px-3 py-1.5">
          <span className="font-mono text-base font-medium text-text">{time}</span>
          <span className="text-[10px] text-muted">{date}</span>
        </div>
      </div>

      {/* Center: System metrics pill */}
      <div className="flex flex-1 items-center justify-center">
        <div className="flex items-center gap-4 rounded-xl border border-border bg-raised px-4 py-2">
          {systemMetrics && (
            <>
              <div className="flex items-center gap-1.5 text-sm">
                <Cpu className={cn("h-4 w-4", statusConfig.color)} />
                <span className="font-mono tabular-nums text-text">{systemMetrics.cpuPercent.toFixed(0)}%</span>
                <span className="text-muted">CPU</span>
              </div>
              <div className="h-5 w-px bg-border mx-1" />
              <div className="flex items-center gap-1.5 text-sm">
                <HardDrive className={cn("h-4 w-4", statusConfig.color)} />
                <span className="font-mono tabular-nums text-text">{systemMetrics.ramUsedGB.toFixed(1)}</span>
                <span className="text-muted">/</span>
                <span className="font-mono tabular-nums text-text">{systemMetrics.ramTotalGB.toFixed(0)}</span>
                <span className="text-muted">GB RAM</span>
              </div>
              <div className="h-5 w-px bg-border mx-1" />
              <div className="flex items-center gap-1.5 text-sm">
                <Network className={cn("h-4 w-4", statusConfig.color)} />
                <span className="font-mono tabular-nums text-text">0.0</span>
                <span className="text-muted">Mbps</span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Right: Runtime status + Voice status */}
      <div className="flex items-center gap-3">
        {/* Runtime status pill */}
        <div className="flex items-center gap-1.5 rounded-xl border border-border bg-raised px-3 py-1.5">
          <span className={cn("flex h-2 w-2 rounded-full", statusConfig.color)} />
          <span className={cn("text-xs font-medium", statusConfig.color)}>{statusConfig.label}</span>
        </div>

        {/* Voice status pill */}
        <div className="flex items-center gap-1.5 rounded-xl border border-border bg-raised px-3 py-1.5">
          <span className={cn("flex h-2 w-2 rounded-full", voiceConfig.color)} />
          <span className={cn("text-xs font-medium", voiceConfig.color)}>{voiceConfig.label}</span>
        </div>
      </div>
    </header>
  );
}