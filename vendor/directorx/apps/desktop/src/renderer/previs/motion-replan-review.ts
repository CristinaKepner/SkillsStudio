import type { ReplanDraft, ReplanQuery } from "../../shared/motion-replan";

export type ReplanReviewScope = Pick<ReplanDraft, "projectId" | "branchId" | "nodeId" | "sceneId">;
const sameScope = (a: ReplanReviewScope | null, b: ReplanReviewScope | null) =>
  a === b || !!a && !!b && a.projectId === b.projectId && a.branchId === b.branchId && a.nodeId === b.nodeId && a.sceneId === b.sceneId;

/** Navigation discards a viewed draft immediately, before its IPC cancellation settles. */
export class MotionReplanReview {
  private current: ReplanDraft | null = null;
  private closed = false;
  private dismissed = new Set<string>();
  private readonly owner: ReplanReviewScope | null;
  constructor(private scope: ReplanReviewScope | null, private readonly options: {
    change(draft: ReplanDraft | null): void;
    cancel(query: ReplanQuery): Promise<unknown>;
    error(error: unknown): void;
  }) { this.owner = scope; }

  receive(draft: ReplanDraft | null, requestedAt?: ReplanReviewScope) {
    // A delayed current() response must not reopen the scene that was just left.
    if (draft && (this.closed || requestedAt && !sameScope(requestedAt, this.scope) && sameScope(draft, requestedAt))) {
      if (sameScope(draft, requestedAt ?? this.owner)) this.discard(draft);
      return;
    }
    if (this.closed || draft && this.dismissed.has(draft.planId)) return;
    this.current = draft;
    this.options.change(draft);
  }

  navigate(next: ReplanReviewScope | null) {
    if (sameScope(next, this.scope)) return;
    if (this.current && sameScope(this.current, this.owner) && !sameScope(next, this.owner)) this.discard(this.current);
    this.scope = next;
  }

  close() {
    this.closed = true;
    // The old keyed StageEditor is still mounted briefly after navigation updates the store.
    // It must not cancel an unseen draft owned by the destination editor during its cleanup.
    if (this.current && sameScope(this.current, this.owner)) this.discard(this.current);
  }

  private discard(draft: ReplanDraft) {
    if (draft.state !== "preview" || this.dismissed.has(draft.planId)) return;
    this.dismissed.add(draft.planId);
    if (this.current?.planId === draft.planId) {
      this.current = null;
      if (!this.closed) this.options.change(null);
    }
    void this.options.cancel({ projectId: draft.projectId, branchId: draft.branchId, planId: draft.planId }).catch(this.options.error);
  }
}
