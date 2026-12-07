import {
  createPlan,
  PlanError,
  transitionPlanReview,
  transitionWorkItem,
  validatePlan,
  type OutputRef,
  type Plan,
  type PlanInput,
  type PlanReviewTransition,
  type PlanTransition,
  type WorkItemFailure,
} from "@dx/contracts/plan";

export type PlanTransitionInput = {
  workItemId?: string;
  expectedRevision: number;
  action: PlanTransition["type"] | PlanReviewTransition["type"];
  kind?: "plan" | "result";
  reason?: string;
  requestId?: string;
  outputRefs?: OutputRef[];
  failure?: WorkItemFailure;
};

/** One turn-scoped plan authority. The host may persist snapshots later; MCP never invents a second plan. */
export class DirectorPlanRuntime {
  private current: Plan | null;

  constructor(initial?: Plan) {
    this.current = initial ?? null;
  }

  create(input: PlanInput): Plan {
    if (this.current) throw new PlanError("invalid_plan", "a plan already exists for this turn", { planId: this.current.id });
    this.current = createPlan(input);
    return this.current;
  }

  read(): Plan | null {
    return this.current;
  }

  transition(input: PlanTransitionInput): Plan {
    if (!this.current) throw new PlanError("invalid_plan", "create a plan before changing work items");
    const fingerprint = input.requestId ? requestFingerprint(input) : null;
    if (input.requestId) {
      const prior = this.current.requestReceipts.find((receipt) => receipt.requestId === input.requestId);
      if (prior) {
        if (prior.fingerprint !== fingerprint) throw new PlanError("idempotency_conflict", "request id was already used with a different plan mutation", { requestId: input.requestId, priorRevision: prior.revision });
        return this.current;
      }
    }
    let next: Plan;
    if (input.action === "request_review" || input.action === "approve_review") {
      next = transitionPlanReview(this.current, input.expectedRevision, this.toReviewTransition(input));
    } else {
      if (!input.workItemId) throw new PlanError("unknown_work_item", "workItemId is required for a work item transition");
      const transition = this.toTransition(input);
      next = transitionWorkItem(this.current, input.workItemId, input.expectedRevision, transition);
    }
    if (input.requestId && fingerprint) {
      next.requestReceipts = [...next.requestReceipts, { requestId: input.requestId, fingerprint, revision: next.revision }];
      validatePlan(next);
    }
    this.current = next;
    return next;
  }

  private toReviewTransition(input: PlanTransitionInput): PlanReviewTransition {
    if (input.action === "approve_review") return { type: "approve_review" };
    return { type: "request_review", kind: input.kind ?? "plan", reason: input.reason };
  }

  private toTransition(input: PlanTransitionInput): PlanTransition {
    switch (input.action) {
      case "succeed": return { type: "succeed", outputRefs: input.outputRefs ?? [] };
      case "fail":
        if (!input.failure) throw new PlanError("invalid_transition", "fail requires a structured failure");
        return { type: "fail", failure: input.failure };
      case "skip": return { type: "skip", reason: input.reason };
      case "block": return { type: "block", reason: input.reason ?? "blocked by the person or an unresolved dependency" };
      case "request_interrupt": return { type: "request_interrupt", reason: input.reason };
      case "request_approval": return { type: "request_approval", reason: input.reason, requestId: input.requestId };
      case "reject": return { type: "reject", reason: input.reason };
      case "start": return { type: "start" };
      case "retry": return { type: "retry" };
      case "unblock": return { type: "unblock" };
      case "acknowledge_interrupt": return { type: "acknowledge_interrupt" };
      case "resume": return { type: "resume" };
      case "approve": return { type: "approve" };
    }
    throw new PlanError("invalid_transition", "unknown plan transition", { action: input.action });
  }
}

function requestFingerprint(input: PlanTransitionInput): string {
  const { requestId: _requestId, ...payload } = input;
  return JSON.stringify(sortValue(payload));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, sortValue(child)]));
}
