import type { PreviewSample, SceneDocument, StageMeshData } from "@dx/previs";
import { createProgramRenderer } from "./previs/projection";
import { prepareL2Mannequin } from "./previs/load-l2-mannequin";
import { renderDialogueAudio, type AudioExportMissing, type AudioExportReport, type AudioExportSource } from "./previs/audio-export";

interface RenderRequest {
  meshes?: Array<[string, StageMeshData]>;
  scene: SceneDocument;
  width: number;
  height: number;
  startFrame: number;
  frameCount: number;
  format?: "video" | "audio" | "package" | "reconstruction-bundle";
  audioSources?: AudioExportSource[];
  audioMissing?: AudioExportMissing[];
  endFrame?: number;
  skipProxy?: boolean;
  preview?: { frame?: number; timeUs?: number; cameraId?: string };
  samples?: PreviewSample[];
}
declare global {
  interface Window {
    dxRender: {
      ready(): Promise<void>;
      onStart(callback: (request: RenderRequest) => void): void;
      frame(index: number, png: string): Promise<void>;
      audio(wav: ArrayBuffer | undefined, report: AudioExportReport): Promise<void>;
      done(error?: string): Promise<void>;
    };
  }
}
window.dxRender.onStart(async (request) => {
  let renderer: ReturnType<typeof createProgramRenderer> | undefined;
  try {
    if (request.format === "audio" || request.format === "package" || request.format === "reconstruction-bundle") {
      const result = await renderDialogueAudio(request.scene,
        { startFrame: request.startFrame, endFrame: request.endFrame! }, request.audioSources ?? [],
        request.audioMissing ?? [], request.format === "audio");
      if (request.format === "reconstruction-bundle" && result.report.missing.some(entry => entry.hash))
        throw new Error("Reconstruction audio incomplete: an attached recording is missing or could not be mixed");
      await window.dxRender.audio(result.wav, result.report);
    }
    if (request.format === "audio" || (request.format === "package" && request.skipProxy)) { await window.dxRender.done(); return; }
    if (request.scene.objects.some(object => object.kind === "character")) await prepareL2Mannequin();
    const canvas = document.querySelector<HTMLCanvasElement>("#program")!;
    renderer = createProgramRenderer(canvas, request.width, request.height, new Map(request.meshes));
    for (let index = 0; index < request.frameCount; index++) {
      const sample = request.samples?.[index] ?? request.preview;
      if (sample)
        renderer.renderPreview(request.scene, sample);
      else renderer.render(request.scene, request.startFrame + index);
      await window.dxRender.frame(index, request.samples ? canvas.toDataURL("image/jpeg", .94) : canvas.toDataURL("image/png"));
    }
    await window.dxRender.done();
  } catch (error) {
    await window.dxRender.done(String(error));
  } finally {
    renderer?.dispose();
  }
});
void window.dxRender.ready();
