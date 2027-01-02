import { APPROVAL_TIMEOUT_MS } from "./permissions.ts";

export type ApprovalDecision = "allow" | "deny" | "timeout" | "cancelled";

export interface ApprovalRequestInfo {
  id: string;
  toolName: string;
  args: unknown;
}

interface Pending {
  resolve: (allowed: boolean) => void;
  toolName: string;
  args: unknown;
  timer: ReturnType<typeof setTimeout>;
}

export class ApprovalManager {
  private pending = new Map<string, Pending>();
  private seq = 0;
  private _currentId: string | null = null;

  private send: (msg: Record<string, unknown>) => void;

  constructor(send: (msg: Record<string, unknown>) => void) {
    this.send = send;
  }

  get currentId(): string | null {
    return this._currentId;
  }

  request(toolName: string, args: unknown, onId?: (id: string) => void, message?: string): Promise<boolean> {
    return new Promise((resolve) => {
      const id = String(++this.seq);
      this._currentId = id;
      onId?.(id);
      const timer = setTimeout(() => {
        const p = this.pending.get(id);
        if (!p) return;
        this.pending.delete(id);
        this.send({ type: "approval-closed", id, decision: "timeout" });
        resolve(false);
      }, APPROVAL_TIMEOUT_MS);
      this.pending.set(id, { resolve, toolName, args, timer });
      this.send({ type: "approval-request", id, toolName, args, message });
    });
  }

  respond(id: string, decision: "allow" | "deny" | "timeout" | "cancelled"): boolean {
    const p = this.pending.get(id);
    if (!p) return false;
    this.pending.delete(id);
    clearTimeout(p.timer);
    this._currentId = id;
    this.send({ type: "approval-closed", id, decision });
    p.resolve(decision === "allow");
    return true;
  }

  denyAll(reason: "timeout" | "cancelled" | "disabled"): number {
    let count = 0;
    for (const id of [...this.pending.keys()]) {
      if (this.respond(id, reason === "disabled" ? "cancelled" : reason)) count++;
    }
    return count;
  }
}
