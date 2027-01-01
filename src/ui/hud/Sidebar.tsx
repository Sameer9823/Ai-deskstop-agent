import { LayoutDashboard, MessageSquare, BrainCircuit, Monitor, Database, Settings as SettingsIcon, CheckCircle, Loader2 } from "lucide-react";
import { cn } from "@/shared/utils";
import { Button } from "../components";

const MENU = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "conversations", label: "Conversations", icon: MessageSquare },
  { id: "agents", label: "Agents", icon: BrainCircuit, coming: true },
  { id: "automation", label: "Automation", icon: Monitor, coming: true },
  { id: "files", label: "Files", icon: Monitor, coming: true },
  { id: "system-monitor", label: "System Monitor", icon: Monitor, coming: true },
  { id: "memory", label: "Memory", icon: Database, coming: true },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

export function Sidebar({ activeTab, onTabChange, onSettingsClick }: { activeTab: string; onTabChange: (tab: string) => void; onSettingsClick: () => void }) {
  return (
    <aside className="col-start-1 row-start-2 row-span-2 flex h-full flex-col border-r border-border bg-surface">
      <div className="flex items-center gap-2 px-3 py-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">
          <span className="text-lg font-bold">J</span>
        </div>
        <div>
          <p className="text-sm font-semibold text-text">JARVIS</p>
          <p className="text-xs text-muted">Your AI Desktop Assistant</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-2" role="navigation" aria-label="Main navigation">
        {MENU.map((item) => (
          <button
            key={item.id}
            disabled={item.coming}
            onClick={() => (item.id === "settings" ? onSettingsClick() : onTabChange(item.id))}
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              activeTab === item.id && "bg-primary/20 text-text",
              item.coming ? "cursor-not-allowed text-muted" : "text-muted hover:text-text"
            )}
            title={item.coming ? "Coming later" : undefined}
          >
            <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.label}</span>
            {item.coming && <span className="ml-auto text-[10px] uppercase">Soon</span>}
          </button>
        ))}
      </nav>
      <div className="m-2 rounded-md border border-border bg-raised p-2">
        <div className="flex items-center gap-2 text-xs text-text">
          <CheckCircle className="h-4 w-4 text-success" aria-hidden="true" />
          <span>SamAI SDK</span>
        </div>
        <p className="mt-1 text-[10px] text-muted">
          <Loader2 className="mr-1 inline h-3 w-3 animate-spin" aria-hidden="true" />
          Connected
        </p>
      </div>
    </aside>
  );
}