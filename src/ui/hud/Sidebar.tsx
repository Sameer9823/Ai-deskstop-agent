import { LayoutDashboard, MessageSquare, BrainCircuit, Cpu, HardDrive, Database, Settings, Zap, Server, Activity, CheckCircle, Loader2, FolderOpen, Mic, MicOff } from "lucide-react";
import { cn } from "@/shared/utils";
import { Button } from "../components";

const MENU = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "conversations", label: "Conversations", icon: MessageSquare },
  { id: "agents", label: "Agents", icon: BrainCircuit, coming: true },
  { id: "automation", label: "Automation", icon: Zap, coming: true },
  { id: "files", label: "Files", icon: FolderOpen, coming: true },
  { id: "system-monitor", label: "System Monitor", icon: Cpu, coming: true },
  { id: "memory", label: "Memory", icon: Database, coming: true },
  { id: "settings", label: "Settings", icon: Settings },
];

interface SidebarProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  onSettingsClick: () => void;
  runtimeStatus: "connected" | "connecting" | "disconnected" | "error";
  voiceModeActive: boolean;
  onVoiceModeToggle: () => void;
}

export function Sidebar({ activeTab, onTabChange, onSettingsClick, runtimeStatus, voiceModeActive, onVoiceModeToggle }: SidebarProps) {
  const statusConfig = {
    connected: { color: "text-success", label: "Connected", icon: <CheckCircle className="h-3 w-3" /> },
    connecting: { color: "text-warning", label: "Connecting…", icon: <Loader2 className="h-3 w-3 animate-spin" /> },
    disconnected: { color: "text-muted", label: "Disconnected", icon: <Activity className="h-3 w-3" /> },
    error: { color: "text-error", label: "Error", icon: <Activity className="h-3 w-3" /> },
  }[runtimeStatus];

  return (
    <aside className="col-start-1 row-start-1 row-end-4 flex h-full flex-col border-r border-border bg-surface/80 backdrop-blur-sm">
      {/* Top branding */}
      <div className="flex h-16 items-center gap-3 border-b border-border px-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-secondary">
          <span className="text-lg font-bold text-white">J</span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-text truncate">JARVIS</p>
          <p className="text-[10px] text-muted truncate uppercase tracking-wider">AI Desktop Assistant</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-3" role="navigation" aria-label="Main navigation">
        {MENU.map((item) => (
          <button
            key={item.id}
            disabled={item.coming}
            onClick={() => {
              if (item.id === "settings") {
                onSettingsClick();
              } else if (!item.coming) {
                onTabChange(item.id);
              }
            }}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              activeTab === item.id
                ? "bg-primary/20 border border-primary/30 text-text"
                : item.coming
                ? "text-muted/50 cursor-not-allowed hover:bg-transparent"
                : "text-muted hover:text-text hover:bg-primary/10 hover:border-primary/20"
            )}
            title={item.coming ? "Coming later" : undefined}
          >
            <item.icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.label}</span>
            {item.coming && (
              <span className="ml-auto text-[10px] font-medium text-muted/50 uppercase tracking-wider">Soon</span>
            )}
          </button>
        ))}
      </nav>

      {/* Voice Mode Toggle */}
      <button
        onClick={onVoiceModeToggle}
        className={cn(
          "m-3 flex w-full items-center justify-center gap-3 rounded-xl border px-3 py-2.5 text-sm font-medium transition-all",
          voiceModeActive
            ? "bg-primary/20 border-primary/30 text-primary"
            : "border-border bg-raised text-text hover:bg-primary/10 hover:border-primary/20"
        )}
        aria-label={voiceModeActive ? "Exit voice mode" : "Enter voice mode"}
      >
        {voiceModeActive ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        <span>{voiceModeActive ? "Exit Voice Mode" : "Voice Mode"}</span>
        {voiceModeActive && <span className="flex h-2 w-2 rounded-full bg-primary animate-pulse" />}
      </button>

      {/* Bottom: SamAI Status Card */}
      <div className="m-3 rounded-xl border border-primary/30 bg-gradient-to-r from-primary/10 to-secondary/5 p-3 glow-card">
        <div className="flex items-center gap-2 mb-2">
          <Server className="h-4 w-4 text-primary" />
          <span className="font-medium text-text text-sm">SamAI SDK</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className={cn("flex h-2 w-2 rounded-full", statusConfig.color)} />
          <span className={cn("font-medium", statusConfig.color)}>{statusConfig.label}</span>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <Button variant="ghost" size="sm" className="text-[11px] h-7 px-2" disabled>
            <CheckCircle className="h-3 w-3 mr-1" />
            Runtime OK
          </Button>
          <Button variant="ghost" size="sm" className="text-[11px] h-7 px-2" disabled>
            <Activity className="h-3 w-3 mr-1" />
            Tools: 8
          </Button>
        </div>
      </div>

      {/* Privacy notice */}
      <div className="mx-3 mb-3 rounded-xl border border-border bg-raised p-3">
        <div className="flex items-center gap-2 text-[10px] text-muted">
          <Activity className="h-3 w-3 text-success" />
          <span>Privacy-first • Local-first</span>
        </div>
      </div>
    </aside>
  );
}