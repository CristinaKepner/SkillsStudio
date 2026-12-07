import type { DialogueWordAlignment } from "@dx/previs";
export interface WordAlignmentRequest { id: string; projectId: string; nodeId: string; sceneId: string; clipId: string }
export interface WordAlignmentProgress { id: string; stage: "downloading" | "decoding" | "aligning"; percent?: number }
export interface WordAlignmentResult { alignment: DialogueWordAlignment }
