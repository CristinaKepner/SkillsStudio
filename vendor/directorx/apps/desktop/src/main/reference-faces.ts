import { execFile } from "node:child_process";
import { join } from "node:path";
import type { ReferenceSubtitle } from "../shared/reference-subtitles";

export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface SpeechRequest {
  kind: "speech";
  pcm: string;
  cacheDir: string;
  language: "zh" | "en";
}
interface FacesRequest {
  kind: "faces";
  paths: string[];
}

function infer<T>(input: SpeechRequest | FacesRequest, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [join(__dirname, "reference-inference-worker.cjs")],
      {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        windowsHide: true,
        signal,
        timeout: 900_000,
        maxBuffer: 8 * 1024 * 1024,
      },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        try {
          resolve(JSON.parse(stdout));
        } catch (e) {
          reject(e);
        }
      },
    );
    child.stdin?.on("error", reject);
    child.stdin?.end(JSON.stringify(input));
  });
}

export function detectReferenceFaces(paths: string[], signal?: AbortSignal) {
  return infer<FaceBox[][]>({ kind: "faces", paths }, signal);
}
export function transcribeReferenceSpeech(request: Omit<SpeechRequest, "kind">, signal?: AbortSignal) {
  return infer<ReferenceSubtitle[]>({ kind: "speech", ...request }, signal);
}
