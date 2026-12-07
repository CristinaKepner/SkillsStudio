import { randomUUID } from "node:crypto";
import { readFile, open } from "node:fs/promises";
import { join } from "node:path";
import { decode } from "jpeg-js";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { modelFiles } from "./speech-model-files";
import type { FaceBox } from "./reference-faces";
import type { ReferenceSubtitle } from "../shared/reference-subtitles";

const options = { executionProviders: ["cpu"], intraOpNumThreads: 2, interOpNumThreads: 1 };
const side = 640;
type Detection = FaceBox & { confidence: number };

function overlap(a: FaceBox, b: FaceBox) {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (w * h) / (a.w * a.h + b.w * b.h - w * h);
}

async function detect(imagePath: string, session: InferenceSession): Promise<FaceBox[]> {
  const image = decode(await readFile(imagePath), {
    useTArray: true,
    maxResolutionInMP: 12,
    maxMemoryUsageInMB: 128,
  });
  const scale = side / Math.max(image.width, image.height);
  const width = Math.max(1, Math.round(image.width * scale)),
    height = Math.max(1, Math.round(image.height * scale));
  const input = new Float32Array(3 * side * side);
  for (let y = 0; y < height; y++) {
    const row = Math.min(image.height - 1, Math.floor(y / scale)) * image.width;
    for (let x = 0; x < width; x++) {
      const source = 4 * (row + Math.min(image.width - 1, Math.floor(x / scale)));
      const index = y * side + x;
      for (let channel = 0; channel < 3; channel++)
        input[index + channel * side * side] = image.data[source + 2 - channel]!;
    }
  }
  const result = await session.run({ input: new Tensor("float32", input, [1, 3, side, side]) });
  const found: Detection[] = [];
  for (const stride of [8, 16, 32]) {
    const classes = result["cls_" + stride]!.data as Float32Array;
    const objects = result["obj_" + stride]!.data as Float32Array;
    const boxes = result["bbox_" + stride]!.data as Float32Array;
    const cols = side / stride;
    for (let i = 0; i < classes.length; i++) {
      const confidence = Math.sqrt(Math.max(0, classes[i]!) * Math.max(0, objects[i]!));
      if (confidence < 0.66) continue;
      const cx = ((i % cols) + boxes[4 * i]!) * stride,
        cy = (Math.floor(i / cols) + boxes[4 * i + 1]!) * stride;
      const w = Math.exp(boxes[4 * i + 2]!) * stride,
        h = Math.exp(boxes[4 * i + 3]!) * stride;
      const x = Math.max(0, (cx - w / 2) / width),
        y = Math.max(0, (cy - h / 2) / height);
      const right = Math.min(1, (cx + w / 2) / width),
        bottom = Math.min(1, (cy + h / 2) / height);
      if (right > x && bottom > y) found.push({ x, y, w: right - x, h: bottom - y, confidence });
    }
  }
  const keep: FaceBox[] = [];
  for (const candidate of found.sort((a, b) => b.confidence - a.confidence)) {
    if (keep.some((previous) => overlap(previous, candidate) > 0.35)) continue;
    const { confidence: _score, ...box } = candidate;
    keep.push(box);
    if (keep.length === 12) break;
  }
  return keep.sort((a, b) => a.x - b.x);
}

/** Decode overlapping audio windows, retaining only tokens whose centres fall in the core interval. */
async function speech(pcm: string, cacheDir: string, language: "en" | "zh") {
  const files = await modelFiles({ id: randomUUID(), cacheDir }, language, () => {});
  const vocab = Object.fromEntries(Object.entries(files.vocab).map(([token, id]) => [id, token]));
  const session = await InferenceSession.create(files.path, options);
  const audio = await open(pcm);
  const tokens: { text: string; at: number }[] = [];
  const rate = 16000,
    block = rate * 12,
    context = rate;
  try {
    const count = Math.floor((await audio.stat()).size / 4);
    for (let core = 0; core < count; core += block) {
      const first = Math.max(0, core - context),
        last = Math.min(count, core + block + context);
      if (last - first < 400) continue;
      const data = new Float32Array(last - first);
      const buffer = Buffer.from(data.buffer);
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await audio.read(buffer, offset, buffer.length - offset, first * 4 + offset);
        if (!bytesRead) throw Error("Incomplete reference audio");
        offset += bytesRead;
      }
      let mean = 0,
        power = 0;
      for (const s of data) {
        mean += s;
        power += s * s;
      }
      mean /= data.length;
      const variance = Math.max(0, power / data.length - mean * mean);
      if (variance < 1e-8) continue;
      const divisor = Math.sqrt(variance + 1e-7);
      for (let i = 0; i < data.length; i++) data[i] = (data[i]! - mean) / divisor;
      const feeds: Record<string, Tensor> = { input_values: new Tensor("float32", data, [1, data.length]) };
      if (session.inputNames.includes("attention_mask"))
        feeds.attention_mask = new Tensor("int64", new BigInt64Array(data.length).fill(1n), [1, data.length]);
      const outputs = await session.run(feeds),
        logits = outputs.logits ?? outputs[session.outputNames[0]!]!;
      const frames = logits.dims[1]!,
        classes = logits.dims[2]!,
        values = logits.data as Float32Array;
      let previous = -1;
      for (let t = 0; t < frames; t++) {
        let best = 0;
        for (let j = 1; j < classes; j++) if (values[t * classes + j]! > values[t * classes + best]!) best = j;
        const sample = first + ((t + 0.5) * data.length) / frames;
        const token = vocab[best];
        if (
          best !== previous &&
          token &&
          !token.startsWith("<") &&
          !token.startsWith("[") &&
          sample >= core &&
          sample < core + block
        )
          tokens.push({ text: token === "|" ? " " : token, at: Math.round((sample * 1e6) / rate) });
        previous = best;
      }
    }
    const lines: ReferenceSubtitle[] = [];
    let words = "",
      start = 0,
      last = 0;
    const finish = () => {
      if (words.trim())
        lines.push({
          startUs: Math.max(0, start - 80_000),
          endUs: Math.min(Math.round((count * 1e6) / rate), last + 180_000),
          text: words.trim(),
        });
      words = "";
    };
    for (const token of tokens) {
      if (token.at - last > 650_000 || (token.at - start > 7_000_000 && (token.text === " " || language === "zh")))
        finish();
      if (!words && token.text === " ") continue;
      if (!words) start = token.at;
      words += token.text;
      last = token.at;
    }
    finish();
    return lines;
  } finally {
    await audio.close();
    await session.release();
  }
}

async function run() {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  const request = JSON.parse(Buffer.concat(chunks).toString());
  if (request.kind === "speech") return speech(request.pcm, request.cacheDir, request.language);
  const session = await InferenceSession.create(join(__dirname, "reference-analysis", "yunet.onnx"), options);
  try {
    const frames = [];
    for (const path of request.paths) frames.push(await detect(path, session));
    return frames;
  } finally {
    await session.release();
  }
}
run()
  .then((result) => process.stdout.write(JSON.stringify(result)))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
