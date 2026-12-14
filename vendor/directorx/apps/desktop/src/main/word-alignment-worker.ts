import { parentPort, workerData } from "node:worker_threads";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { emptyWordAlignment, type DialogueClip, type DialogueWordAlignment } from "@dx/previs";
import { alignCtc } from "./ctc-alignment";
import type { WordAlignmentProgress } from "../shared/word-alignment";

export interface AlignmentWorkerInput { id: string; clip: DialogueClip; audioPath: string; ffmpeg: string; cacheDir: string }
import { modelFiles } from "./speech-model-files";
export async function runWordAlignment(input: AlignmentWorkerInput, progress: (p: WordAlignmentProgress) => void): Promise<DialogueWordAlignment> {
  const { clip } = input;
  if (!clip.audio || !clip.wordAlignmentEnabled || !clip.text.trim() || !Number.isSafeInteger(clip.durationUs) ||
    clip.durationUs <= 0 || clip.durationUs > 30_000_000 || clip.text.length > 512)
    throw new Error("自动对齐支持单条 30 秒、512 字符以内的已配音对白 / Split recorded dialogue into clips up to 30 seconds and 512 characters");
  const language = /[\p{Script=Han}]/u.test(clip.text) ? "zh" : "en";
  progress({ id: input.id, stage: "downloading", percent: 0 });
  const files = await modelFiles(input, language, progress);
  progress({ id: input.id, stage: "decoding" });
  const { stdout } = await promisify(execFile)(input.ffmpeg, ["-v", "error", "-nostdin", "-ss", String(clip.audio.offsetUs / 1e6),
    "-i", input.audioPath, "-t", String(clip.durationUs / 1e6), "-ac", "1", "-ar", "16000", "-f", "f32le", "pipe:1"],
    { encoding: "buffer", maxBuffer: 2_000_000, timeout: 60_000, windowsHide: true });
  const pcm = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength));
  if (pcm.length < 400) throw new Error("录音太短 / Audio is too short");
  let mean = 0; for (const v of pcm) mean += v; mean /= pcm.length;
  let variance = 0; for (const v of pcm) variance += (v - mean) ** 2; variance /= pcm.length;
  if (variance < 1e-8) throw new Error("录音没有可辨识的人声，请检查音频 / No usable speech; check the recording");
  for (let i = 0; i < pcm.length; i++) pcm[i] = (pcm[i]! - mean) / Math.sqrt(variance + 1e-7);
  progress({ id: input.id, stage: "aligning" });
  const session = await InferenceSession.create(files.path, { executionProviders: ["cpu"], intraOpNumThreads: 2, interOpNumThreads: 1 });
  try {
    const feeds: Record<string, Tensor> = { input_values: new Tensor("float32", pcm, [1, pcm.length]) };
    if (session.inputNames.includes("attention_mask")) feeds.attention_mask = new Tensor("int64", new BigInt64Array(pcm.length).fill(1n), [1, pcm.length]);
    const output = await session.run(feeds), logits = output.logits ?? output[session.outputNames[0]!]!;
    const words = alignCtc(logits.data as Float32Array, logits.dims[1]!, logits.dims[2]!, files.vocab, clip.text, clip.durationUs, language);
    return { ...emptyWordAlignment(clip), method: "ctc", model: files.model.repo + "@" + files.model.revision, words };
  } finally { await session.release(); }
}
if (parentPort && workerData) {
  void runWordAlignment(workerData as AlignmentWorkerInput, progress => parentPort!.postMessage({ progress }))
    .then(alignment => parentPort!.postMessage({ alignment }), error => parentPort!.postMessage({ error: String(error) }));
}
// Desktop jobs run out of process: cancelling native ONNX threads must never abort Electron main.
const utilityPort = (process as unknown as { parentPort?: {
  once(event: "message", listener: (event: { data: AlignmentWorkerInput }) => void): void;
  postMessage(value: unknown): void;
} }).parentPort;
utilityPort?.once("message", ({ data }) => {
  void runWordAlignment(data, progress => utilityPort.postMessage({ progress }))
    .then(alignment => utilityPort.postMessage({ alignment }), error => utilityPort.postMessage({ error: String(error) }));
});
