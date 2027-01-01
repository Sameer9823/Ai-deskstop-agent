import { Mic, Cpu, HardDrive, Network } from "lucide-react";

export function TopBar({ runtimeStatus, systemMetrics }: { runtimeStatus: string; systemMetrics: { cpuPercent: number; ramUsedGB: number; ramTotalGB: number } | null }) {
  const now = new Date();
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const date = now.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  const connected = runtimeStatus === "connected";
  return (
    <header className="col-start-1 col-span-3 row-start-1 flex items-center justify-between gap-3 border-b border-border bg-surface px-3 py-2">
      <div className="flex items-center gap-2 rounded-lg border border-border bg-raised px-2 py-1">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">J</div>
        <span className="text-sm font-semibold text-text">JARVIS</span>
      </div>
      <div className="flex items-center gap-3 rounded-lg border border-border bg-raised px-3 py-1 text-xs text-muted">
        <span className="text-text">{time}</span>
        <span>{date}</span>
        <span className="flex items-center gap-1"><Cpu className="h-3 w-3" aria-hidden="true" />{systemMetrics ? `${systemMetrics.cpuPercent.toFixed(0)}%` : "0%"} CPU</span>
        <span className="flex items-center gap-1"><HardDrive className="h-3 w-3" aria-hidden="true" />{systemMetrics ? `${(systemMetrics.ramUsedGB / 1024).toFixed(1)}/${systemMetrics.ramTotalGB.toFixed(0)} GB` : "0.0/0 GB"} RAM</span>
        <span className="flex items-center gap-1"><Network className="h-3 w-3" aria-hidden="true" />0.0 Mbps</span>
      </div>
      <div className={`flex items-center gap-1 rounded-full border px-2 py-1 ${connected ? "border-success text-success" : "border-border text-muted"}`}>
        <Mic className="h-4 w-4" aria-hidden="true" />
        <span className="text-xs">{connected ? "Voice idle" : "Voice offline"}</span>
      </div>
    </header>
  );
}