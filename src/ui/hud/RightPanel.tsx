import { Activity, Bot, CheckCircle, Plus, Zap } from "lucide-react";
import type { ToolActivity, AgentState, Message } from "@/shared/types";

export function RightPanel({ agentState, toolActivity, messages }: { agentState: AgentState; toolActivity: ToolActivity[]; messages: Message[] }) {
  return (
    <aside className="col-start-3 row-start-2 row-span-2 flex h-full flex-col gap-2 overflow-y-auto border-l border-border bg-surface p-2">
      <section>
        <h2 className="text-xs font-semibold uppercase text-muted">Current Task</h2>
        <p className="mt-1 text-sm text-text">{agentState.currentTask}</p>
      </section>
      <section>
        <h2 className="text-xs font-semibold uppercase text-muted">Active Agent</h2>
        <p className="mt-1 flex items-center gap-1 text-sm text-text"><Bot className="h-4 w-4" aria-hidden="true" />{agentState.currentAgent}</p>
      </section>
      <section>
        <h2 className="text-xs font-semibold uppercase text-muted">Quick Actions</h2>
        <div className="mt-1 grid grid-cols-3 gap-1">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <button key={i} disabled className="flex flex-col items-center gap-1 rounded-md border border-border bg-raised p-2 text-[10px] text-muted disabled:cursor-not-allowed">
              <Zap className="h-4 w-4" aria-hidden="true" />Action {i + 1}<span className="text-[9px]">Soon</span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <h2 className="text-xs font-semibold uppercase text-muted">Recent Activity</h2>
        <ul className="mt-1 space-y-1 text-xs text-muted">
          {toolActivity.slice(-4).map((t) => (
            <li key={t.id} className="flex items-center gap-1">
              <CheckCircle className={t.status === "failed" ? "h-3 w-3 text-warning" : "h-3 w-3 text-success"} aria-hidden="true" />
              {t.name}
            </li>
          ))}
          {toolActivity.length === 0 && <li>No recent activity</li>}
        </ul>
      </section>
    </aside>
  );
}