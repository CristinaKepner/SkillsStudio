import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { MediaType } from "@dx/contracts";
import { findFfmpeg, findFfprobe } from "./media-tools";
export * from "./media-tools";

const run = promisify(execFile);

/**
 * Identify media by its bytes, never by its name: the MIME type is verified by decoding.
 * Images are measured from their headers; video and audio through ffprobe when it is installed. A file
 * that is not one of these types is refused at import.
 */

export interface Probed {
  mime: string;
  mediaType: MediaType;
  ext: string;
  width: number | null;
  height: number | null;
  durationUs: number | null;
  codec: string | null;
}

const ascii = (b: Uint8Array, start: number, len: number) => String.fromCharCode(...b.subarray(start, start + len));

export function sniff(b: Uint8Array): { mime: string; mediaType: MediaType; ext: string } | null {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && ascii(b, 1, 3) === "PNG") return { mime: "image/png", mediaType: "image", ext: "png" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", mediaType: "image", ext: "jpg" };
  if (ascii(b, 0, 4) === "GIF8") return { mime: "image/gif", mediaType: "image", ext: "gif" };
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return { mime: "image/webp", mediaType: "image", ext: "webp" };
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WAVE") return { mime: "audio/wav", mediaType: "audio", ext: "wav" };
  if (b[0] === 0x42 && b[1] === 0x4d) return { mime: "image/bmp", mediaType: "image", ext: "bmp" };
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 0x2a))
    return { mime: "image/tiff", mediaType: "image", ext: "tiff" };
  if (ascii(b, 4, 4) === "ftyp") {
    const brand = ascii(b, 8, 4);
    if (/^(heic|heix|hevc|mif1|msf1)/.test(brand)) return { mime: "image/heic", mediaType: "image", ext: "heic" };
    if (/^M4A|^M4B/.test(brand)) return { mime: "audio/mp4", mediaType: "audio", ext: "m4a" };
    if (/^qt/.test(brand)) return { mime: "video/quicktime", mediaType: "video", ext: "mov" };
    return { mime: "video/mp4", mediaType: "video", ext: "mp4" };
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { mime: "video/webm", mediaType: "video", ext: "webm" };
  if (ascii(b, 0, 3) === "ID3" || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0)) return { mime: "audio/mpeg", mediaType: "audio", ext: "mp3" };
  if (ascii(b, 0, 4) === "OggS") return { mime: "audio/ogg", mediaType: "audio", ext: "ogg" };
  if (ascii(b, 0, 4) === "fLaC") return { mime: "audio/flac", mediaType: "audio", ext: "flac" };
  return null;
}

/** Width and height from an image header. */
export function imageSize(b: Uint8Array, mime: string): { width: number; height: number } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  try {
    switch (mime) {
      case "image/png":
        return { width: dv.getUint32(16), height: dv.getUint32(20) };
      case "image/gif":
        return { width: dv.getUint16(6, true), height: dv.getUint16(8, true) };
      case "image/bmp":
        return { width: dv.getInt32(18, true), height: Math.abs(dv.getInt32(22, true)) };
      case "image/webp": {
        const chunk = ascii(b, 12, 4);
        if (chunk === "VP8 ") return { width: dv.getUint16(26, true) & 0x3fff, height: dv.getUint16(28, true) & 0x3fff };
        if (chunk === "VP8L") {
          const bits = dv.getUint32(21, true);
          return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
        }
        if (chunk === "VP8X") {
          const w = 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16));
          const h = 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16));
          return { width: w, height: h };
        }
        return null;
      }
      case "image/jpeg": {
        let i = 2;
        while (i + 9 < b.length) {
          if (b[i] !== 0xff) {
            i++;
            continue;
          }
          const marker = b[i + 1]!;
          const len = dv.getUint16(i + 2);
          // SOF0–SOF15 except DHT (C4), JPG (C8) and DAC (CC)
          if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
            return { height: dv.getUint16(i + 5), width: dv.getUint16(i + 7) };
          }
          i += 2 + len;
        }
        return null;
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/** ffprobe with an argument array (never a shell string). Null when ffprobe is not installed. */
export async function ffprobe(path: string): Promise<{ width: number | null; height: number | null; durationUs: number | null; codec: string | null } | null> {
  const bin = findFfprobe();
  if (!bin) return null;
  try {
    const { stdout } = await run(bin, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", path], { timeout: 20_000, maxBuffer: 4 << 20 });
    const j = JSON.parse(stdout) as { format?: { duration?: string }; streams?: Array<{ codec_type?: string; codec_name?: string; width?: number; height?: number; duration?: string }> };
    const v = j.streams?.find((s) => s.codec_type === "video");
    const a = j.streams?.find((s) => s.codec_type === "audio");
    const dur = Number(j.format?.duration ?? v?.duration ?? a?.duration);
    return {
      width: v?.width ?? null,
      height: v?.height ?? null,
      durationUs: Number.isFinite(dur) ? Math.round(dur * 1_000_000) : null,
      codec: (v ?? a)?.codec_name ?? null,
    };
  } catch {
    return null;
  }
}

/** The first frame of a clip as PNG bytes, through ffmpeg. */
export async function firstFrame(videoPath: string, outPath: string): Promise<boolean> {
  const bin = findFfmpeg();
  if (!bin) return false;
  try {
    await run(bin, ["-v", "error", "-y", "-i", videoPath, "-frames:v", "1", "-f", "image2", outPath], { timeout: 30_000 });
    return true;
  } catch {
    return false;
  }
}
