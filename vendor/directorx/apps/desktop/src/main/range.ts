import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname } from "node:path";
import { Readable } from "node:stream";

/**
 * Project media for the renderer, served by range: a video or a sound can only be scrubbed when the player may ask
 * for any part of the file (206 Partial Content), so the dx-asset protocol answers ranges itself.
 */

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".tiff": "image/tiff",
  ".heic": "image/heic",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
};

/** The bytes a Range header asks for, inclusive; null for the whole file; "unsatisfiable" past the end. */
export function byteRange(header: string | null, size: number): { start: number; end: number } | null | "unsatisfiable" {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  // Several ranges, or a unit we don't serve: send the whole file, which the player also accepts.
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) {
    // A suffix: the last n bytes.
    const n = Number(m[2]);
    if (n === 0) return "unsatisfiable";
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(m[1]);
  const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || end < start) return "unsatisfiable";
  return { start, end };
}

export async function fileResponse(path: string, rangeHeader: string | null): Promise<Response> {
  const size = (await stat(path)).size;
  const type = MIME[extname(path).toLowerCase()] ?? "application/octet-stream";
  const r = byteRange(rangeHeader, size);
  if (r === "unsatisfiable") return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  const body = (start: number, end: number) => Readable.toWeb(createReadStream(path, { start, end })) as unknown as ReadableStream;
  if (!r) return new Response(body(0, Math.max(0, size - 1)), { status: 200, headers: { "Content-Type": type, "Content-Length": String(size), "Accept-Ranges": "bytes" } });
  return new Response(body(r.start, r.end), {
    status: 206,
    headers: { "Content-Type": type, "Content-Length": String(r.end - r.start + 1), "Content-Range": `bytes ${r.start}-${r.end}/${size}`, "Accept-Ranges": "bytes" },
  });
}
