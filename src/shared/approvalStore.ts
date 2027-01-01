export interface PendingApproval {
  tool: string;
  args: unknown;
  createdAt: number;
  responded: boolean;
}

export class ApprovalStore {
  private pending = new Map<string, PendingApproval>();

  add(id: string, tool: string, args: unknown): void {
    this.pending.set(id, { tool, args, createdAt: Date.now(), responded: false });
  }

  get(id: string): PendingApproval | undefined {
    return this.pending.get(id);
  }

  // Returns true if this response should be honored; false if unknown/duplicate.
  respond(id: string, decision: "allow" | "deny"): boolean {
    const p = this.pending.get(id);
    if (!p || p.responded) return false;
    p.responded = true;
    return true;
  }

  // Keep allow pending until approval-result arrives; finalize deny/timeout/cancel now.
  finalize(id: string, decision: "allow" | "deny" | "timeout" | "cancelled"): boolean {
    const p = this.pending.get(id);
    if (!p) return false;
    if (decision === "allow") {
      p.responded = true;
      return false; // keep until result
    }
    this.pending.delete(id);
    return true;
  }

  recordResult(id: string): PendingApproval | undefined {
    const p = this.pending.get(id);
    if (p) this.pending.delete(id);
    return p;
  }
}
