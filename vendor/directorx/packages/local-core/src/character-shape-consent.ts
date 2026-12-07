import { DxError, type ActorContext, type Command, type CommandResult } from "@dx/contracts";
import type { Core } from "./core";

export interface CharacterShapePrompt {
  projectId: string;
  turnId: string;
  characterName: string;
}
export type ConfirmCharacterShape = (prompt: CharacterShapePrompt, signal: AbortSignal) => Promise<boolean>;

/** One instance belongs to one authenticated, focused director turn, including its reconnects. */
export class CharacterShapeConsent {
  private readonly controller = new AbortController();
  private readonly pending = new Map<string, Promise<boolean>>();
  private readonly declined = new Set<string>();

  constructor(private readonly confirm: ConfirmCharacterShape) {}

  close(): void {
    this.controller.abort();
    this.pending.clear();
  }

  private ask(id: string, head: string, prompt: CharacterShapePrompt): Promise<boolean> {
    if (this.declined.has(id) || this.controller.signal.aborted) return Promise.resolve(false);
    // A concurrent edit can replace a character and reuse its ID. Only share dialogs for the same revision.
    const key = JSON.stringify([id, head]);
    const existing = this.pending.get(key);
    if (existing) return existing;
    const decision = this.confirm(prompt, this.controller.signal).then(allowed => {
      if (!allowed) this.declined.add(id);
      return allowed;
    }).finally(() => this.pending.delete(key));
    this.pending.set(key, decision);
    return decision;
  }

  async dispatch(core: Core, actor: ActorContext, raw: unknown): Promise<CommandResult> {
    let result = await core.dispatch(raw, actor);
    // A batch can reshape multiple characters. Each prompt is derived from a real core denial.
    const verified = new Set<string>();
    while (!result.ok && result.error.code === "permission.denied" &&
      result.error.details?.reason === "character-shape-grant-required") {
      const id = result.error.details.objectId;
      if (typeof id !== "string" || !actor.turnId || verified.has(id)) return result;
      const cmd = raw as Command<{nodeId: string; sceneId: string; expectedSceneRevision: number}>;
      if (cmd.operation !== "previs.apply" || !cmd.branchId || !cmd.expectedHead) return result;
      const scope = {projectId: cmd.projectId, branchId: cmd.branchId, nodeId: cmd.payload.nodeId, sceneId: cmd.payload.sceneId};
      const target = () => {
        if (core.closed || this.controller.signal.aborted || core.view().head !== cmd.expectedHead)
          throw new DxError("state.stale", {reason: "character-shape-request-expired"});
        const character = core.directorCharacterShapeTarget(actor, scope, id);
        const {scene} = core.read({kind:"previs.read", nodeId:scope.nodeId, sceneId:scope.sceneId}) as {scene:{revision:number}};
        if (scene.revision !== cmd.payload.expectedSceneRevision) throw new DxError("state.stale", {reason:"character-shape-scene-changed"});
        return character;
      };
      const character = target();
      const allowed = await this.ask(id, cmd.expectedHead, {projectId: scope.projectId, turnId: actor.turnId, characterName: character.name});
      if (!allowed) throw new DxError("permission.denied", {reason: "user-declined-character-shape", objectId: id});
      target();
      core.grantDirectorCharacterShape(actor, scope, id);
      verified.add(id);
      result = await core.dispatch(raw, actor);
    }
    return result;
  }
}
