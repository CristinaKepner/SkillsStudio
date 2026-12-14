import { mkdir, readFile, stat, rename, unlink, open } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { WordAlignmentProgress } from "../shared/word-alignment";
const models = {
  zh: { repo: "onnx-community/wav2vec2-large-xlsr-53-chinese-zh-cn-ONNX", revision: "269b21c2b6ea9bebaa5d6b17bfeebf5a23beaa7b",
    size: 320943727, hash: "0dfb758126e2ed0fbc5e10df35320800a68b231dbb3d9db91555c676f57a5ec8" },
  en: { repo: "Xenova/wav2vec2-base-960h", revision: "a19f851b3d42865797e410752b4c570c871e4825",
    size: 95286046, hash: "cd5040c147381580ed73258143dd8e0c28e800a09e74ee42ee2b3e8cb4d760a3" },
};
async function sha256(path: string) {
  const hash = createHash("sha256"); for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest("hex");
}
export async function modelFiles(input: { id:string; cacheDir:string }, language: "zh" | "en", progress: (p: WordAlignmentProgress) => void) {
  const model = models[language], directory = join(input.cacheDir, language + "-" + model.revision);
  await mkdir(directory, { recursive: true });
  for (const file of ["vocab.json", "onnx/model_quantized.onnx"]) {
    const binary = file.endsWith(".onnx"), target = join(directory, binary ? "model.onnx" : file);
    const size = (await stat(target).catch(() => null))?.size;
    if (size && (binary ? size === model.size && await sha256(target) === model.hash : size < 1_000_000)) continue;
    const response = await fetch(`https://huggingface.co/${model.repo}/resolve/${model.revision}/${file}`, { signal: AbortSignal.timeout(600_000) });
    if (!response.ok || !response.body) throw new Error("模型下载失败，请联网后重试 / Model download failed; check your connection");
    const temp = target + "." + input.id + ".tmp", handle = await open(temp, "w"); let count = 0, last = -1;
    try {
      for await (const value of response.body as unknown as AsyncIterable<Uint8Array>) {
        count += value.length;
        if (count > (binary ? model.size : 1_000_000)) throw new Error("alignment-model-size");
        let written = 0;
        while (written < value.length) written += (await handle.write(value, written, value.length - written)).bytesWritten;
        const percent = Math.floor(count / model.size * 100);
        if (binary && percent !== last) { last = percent; progress({ id: input.id, stage: "downloading", percent }); }
      }
      await handle.close();
      if (binary && (count !== model.size || await sha256(temp) !== model.hash)) throw new Error("alignment-model-checksum");
      await rename(temp, target);
    } finally { await handle.close().catch(() => {}); await unlink(temp).catch(() => {}); }
  }
  return { model, path: join(directory, "model.onnx"), vocab: JSON.parse(await readFile(join(directory, "vocab.json"), "utf8")) as Record<string, number> };
}
