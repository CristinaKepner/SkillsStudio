import type { ReferenceActorMark, ReferencePrompt } from "@dx/previs";

export interface ReferenceRequest {
  projectId: string;
  assetHash: string;
  jobId: string;
  /** Original display name from the file picker. */
  name?: string;
  /** Opt-in. Sends representative images to the user's Codex model. */
  vision?: boolean;
  smartWhiteModel?: boolean;
  attachAudio?: boolean;
  dialogueMode?: "auto" | "speech-en" | "speech-zh";
}

export interface ReferenceProgress {
  jobId: string;
  progress: number;
  phase: "scan" | "frames" | "faces" | "dialogue" | "vision" | "audio";
}

export interface ReferencePerson {
  color?: string;
  posture?: "standing" | "seated";
  label: string;
  /** Screen-space centre, origin at top left, normalized to the visible frame. */
  x: number;
  y: number;
  /** Estimated full-body projection, which can exceed one for a close-up. */
  height: number;
  whiteModel?: ReferenceActorMark["whiteModel"];
}

export interface ReferenceShot {
  startUs: number;
  endUs: number;
  keyframeUs: number;
  cameraKeys?: import("@dx/previs").CameraKeyframe[];
  thumbnail: string;
  color: string;
  brightness: number;
  people: ReferencePerson[];
  prompts?: ReferencePrompt[];
  props?: import("@dx/previs").ReferenceSetProp[];
  setObjects?: import("@dx/previs").ReferenceSetObject[];
  peopleSource?: "faces" | "vision";
  description?: string;
  framing?: "wide" | "medium" | "close";
  setting?: "interior" | "exterior";
  motion?: "static" | "pan" | "push" | "unknown";
}

export interface ReferenceDialogue {
  lines: Array<{ startUs: number; endUs: number; text: string }>;
  source: "embedded" | "ocr" | "speech" | "none";
  warning?: string;
}

export interface ReferenceAudio {
  hash: string;
  assetHash: string;
  durationUs: number;
  peaks: number[];
  mime: string;
}

export interface ReferenceAnalysis {
  audio?: ReferenceAudio;
  dialogue: ReferenceDialogue;
  durationUs: number;
  width: number;
  height: number;
  fps: number;
  shots: ReferenceShot[];
  visionModel?: import("@dx/director").CodexSelection;
  visionStatus: "off" | "complete" | "partial" | "unavailable";
  warning?: string;
}

export interface ReferenceVideoBridge {
  copyPrompt(text: string): Promise<void>;
  analyze(request: ReferenceRequest): Promise<ReferenceAnalysis>;
  cancel(jobId: string): Promise<void>;
  onProgress(fn: (progress: ReferenceProgress) => void): () => void;
}
