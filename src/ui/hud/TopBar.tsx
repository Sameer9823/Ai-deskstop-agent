import { Mic, Cpu, HardDrive, Network } from "lucide-react";

export function TopBar({ systemMetrics }: { runtimeStatus: string; systemMetrics: { cpuPercent: number; ramUsedGB: number; ramTotalGB: number } | null }) {
  const now = new Date();
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const date = now.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  return (
    <header className="col-start-2 row-start-1 flex items-center justify-between border-b border-border bg-surface px-3 py-2">
      <div className="flex items-center gap-3">
        <div className="text-sm font-medium text-text">{time}</div>
        <div className="text-xs text-muted">{date}</div>
      </div>
      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="flex items-center gap-1"><Cpu className="h-3 w-3" aria-hidden="true" />{systemMetrics ? `${systemMetrics.cpuPercent.toFixed(0)}%` : "0%"} CPU</span>
        <span className="flex items-center gap-1"><HardDrive className="h-3 w-3" aria-hidden="true" />{systemMetrics ? `${(systemMetrics.ramUsedGB / 1024).toFixed(1)}/${systemMetrics.ramTotalGB.toFixed(0)} GB` : "0.0/0 GB"} RAM</span>
        <span className="flex items-center gap-1"><Network className="h-3 w-3" aria-hidden="true" />0.0 Mbps</span>
      </div>
      <div className="flex items-center gap-1 rounded-full border border-border px-2 py-1">
        <Mic className="h-4 w-4 text-success" aria-hidden="true" />
        <span className="text-xs text-success">Voice idle</span>
      </div>
    </header>
  );
}