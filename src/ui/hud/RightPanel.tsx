import { Activity, Bot, CheckCircle, Zap, Clock, AlertCircle, Trash2, Edit2, Plus, FolderOpen, Cpu, Database, Shield, Loader2 } from "lucide-react";
import { cn } from "@/shared/utils";
import { Button, Badge, Card, CardContent, CardHeader, CardTitle, ScrollArea } from "../components";
import type { ToolActivity, AgentState, Message } from "@/shared/types";

const QUICK_ACTIONS = [
  { id: "system-info", label: "System Info", icon: Cpu, tool: "get_system_info", comingSoon: false },
  { id: "list-files", label: "List Files", icon: FolderOpen, tool: "list_folder", comingSoon: false },
  { id: "search-files", label: "Search Files", icon: Database, tool: "search_files", comingSoon: false },
  { id: "list-windows", label: "List Windows", icon: Activity, tool: "list_windows", comingSoon: false },
  { id: "screenshot", label: "Screenshot", icon: Shield, tool: "capture_screenshot", comingSoon: false },
  { id: "open-app", label: "Open App", icon: Plus, tool: "open_application", comingSoon: true },
];

interface RightPanelProps {
  agentState: AgentState;
  toolActivity: ToolActivity[];
  messages: Message[];
  onQuickAction?: (tool: string) => void;
}

export function RightPanel({ agentState, toolActivity, messages, onQuickAction }: RightPanelProps) {
  const recentTools = toolActivity.slice(-5).reverse();

  return (
    <aside className="col-start-3 row-start-2 row-span-2 flex h-full flex-col gap-3 overflow-y-auto border-l border-border bg-surface/80 backdrop-blur-sm p-3">
      {/* Current Task */}
      <Card className="glow-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
            <Activity className="h-3 w-3" />
            Current Task
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <p className="text-sm text-text">{agentState.currentTask || "Awaiting command…"}</p>
        </CardContent>
      </Card>

      {/* Active Agent */}
      <Card className="glow-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
            <Bot className="h-3 w-3" />
            Active Agent
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/20">
              <Bot className="h-4 w-4 text-primary" />
            </div>
            <div>
              <p className="font-medium text-text text-sm">{agentState.currentAgent}</p>
              <p className="text-[10px] text-muted">{agentState.isActive ? "Active" : "Idle"}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Quick Actions - 6 buttons */}
      <Card className="glow-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
            <Zap className="h-3 w-3" />
            Quick Actions
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="grid grid-cols-3 gap-2">
            {QUICK_ACTIONS.map((action) => (
              <Button
                key={action.id}
                variant={action.comingSoon ? "ghost" : "outline"}
                size="sm"
                className={cn(
                  "flex flex-col items-center gap-1 h-20 px-2 text-[10px]",
                  action.comingSoon ? "text-muted/50 cursor-not-allowed" : "text-text hover:bg-primary/10 hover:border-primary/30"
                )}
                onClick={() => !action.comingSoon && onQuickAction?.(action.tool)}
                disabled={action.comingSoon}
                title={action.comingSoon ? "Coming later" : undefined}
              >
                <action.icon className="h-4 w-4" aria-hidden="true" />
                <span className="truncate text-center">{action.label}</span>
                {action.comingSoon && <span className="text-[9px] text-muted/50">Soon</span>}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Recent Activity from audit log */}
      <Card className="glow-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
            <Clock className="h-3 w-3" />
            Recent Activity
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <ScrollArea className="max-h-64">
            {recentTools.length > 0 ? (
              <div className="space-y-2">
                {recentTools.map((tool) => (
                  <div key={tool.id} className="flex items-center gap-2 text-xs">
                    <Badge
                      variant={
                        tool.status === "running" ? "default" :
                        tool.status === "completed" ? "success" : "destructive"
                      }
                      className={cn("shrink-0 h-5 px-2 text-[10px]", tool.status === "running" && "animate-pulse")}
                    >
                      {tool.status === "running" && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}
                      {tool.status === "completed" && <CheckCircle className="h-3 w-3 mr-1" />}
                      {tool.status === "failed" && <AlertCircle className="h-3 w-3 mr-1" />}
                      {tool.name}
                    </Badge>
                    <div className="flex-1 min-w-0 text-muted truncate">
                      {tool.status === "running"
                        ? "Running…"
                        : tool.status === "completed"
                        ? "Completed"
                        : `Failed: ${tool.error || "Unknown error"}`}
                    </div>
                    <span className="text-[10px] text-muted/50 font-mono">
                      {new Date(tool.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex h-24 items-center justify-center">
                <p className="text-sm text-muted/50">No recent activity</p>
              </div>
            )}
          </ScrollArea>
        </CardContent>
      </Card>

      {/* System Status Indicators */}
      <Card className="glow-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
            <Cpu className="h-3 w-3" />
            System Status
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-muted">
              <Cpu className="h-3 w-3" />
              <span>CPU Monitor</span>
            </div>
            <div className="flex items-center gap-1.5 text-muted">
              <Database className="h-3 w-3" />
              <span>Memory</span>
            </div>
            <div className="flex items-center gap-1.5 text-muted">
              <Shield className="h-3 w-3" />
              <span>Security</span>
            </div>
            <div className="flex items-center gap-1.5 text-muted">
              <Activity className="h-3 w-3" />
              <span>Network</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </aside>
  );
}