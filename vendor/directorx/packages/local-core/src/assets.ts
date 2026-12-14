import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { DxError, type MediaType } from "@dx/contracts";
import { ffprobe, imageSize, sniff, type Probed } from "./probe";

/**
 * Immutable, content-addressed media: bytes stream into a
 * size-limited quarantine file while they are hashed, are identified by decoding their header, fsynced,
 * then renamed on the same volume to assets/<2 hex>/<sha256>.<ext>. Only then may an event reference
 * them. A crash in between leaves an orphan in .incoming/, never a dangling reference.
 */

export interface StoredAsset extends Probed {
  hash: string;
  sizeBytes: number;
  relativePath: string;
  name: string | null;
}

const LIMITS: Record<MediaType, number> = {
  image: 50 * 1024 * 1024,
  video: 1024 * 1024 * 1024,
  audio: 200 * 1024 * 1024,
};
const ABSOLUTE_LIMIT = 1024 * 1024 * 1024;

export class AssetStore {
  constructor(readonly root: string) {}

  private incoming(): string {
    return join(this.root, ".incoming");
  }

  pathOf(relativePath: string): string {
    if (relativePath.startsWith("/") || relativePath.includes("..")) throw new DxError("input.invalid", { reason: "unsafe-path" });
    return join(this.root, relativePath);
  }

  async importFile(path: string, name: string | null = basename(path)): Promise<StoredAsset> {
    const st = await stat(path).catch(() => null);
    if (!st || !st.isFile()) throw new DxError("asset.missing", { reason: "not-a-file" });
    if (st.size > ABSOLUTE_LIMIT) throw new DxError("input.invalid", { reason: "file-too-large" });
    return this.ingest(createReadStream(path), name);
  }

  async importBytes(bytes: Uint8Array, name: string | null = null): Promise<StoredAsset> {
    return this.ingest(Readable.from([Buffer.from(bytes)]), name);
  }

  /** Download into quarantine at once (provider URLs expire), refusing anything over the limit. */
  async importUrl(url: string, signal?: AbortSignal, name: string | null = null): Promise<StoredAsset> {
    const timeout = AbortSignal.timeout(10 * 60_000);
    const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout }).catch((err) => {
      throw new DxError("vendor.busy", { reason: "download-failed", message: String(err?.message ?? err).slice(0, 200) }, ["retry"]);
    });
    if (!res.ok || !res.body) throw new DxError("output.empty", { reason: "download-status", status: res.status });
    return this.ingest(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream), name);
  }

  private async ingest(source: Readable, name: string | null): Promise<StoredAsset> {
    await mkdir(this.incoming(), { recursive: true });
    const tmp = join(this.incoming(), randomUUID());
    const hash = createHash("sha256");
    let size = 0;
    let head = Buffer.alloc(0);
    try {
      await pipeline(
        source,
        async function* (chunks: AsyncIterable<Buffer>) {
          for await (const chunk of chunks) {
            size += chunk.length;
            if (size > ABSOLUTE_LIMIT) throw new DxError("input.invalid", { reason: "file-too-large" });
            if (head.length < 64) head = Buffer.concat([head, chunk]).subarray(0, 64);
            hash.update(chunk);
            yield chunk;
          }
        },
        createWriteStream(tmp),
      );
      const kind = sniff(head);
      if (!kind) throw new DxError("input.invalid", { reason: "unsupported-file", allowed: "png, jpeg, webp, gif, bmp, tiff, heic, mp4, mov, webm, wav, mp3, m4a, ogg, flac" });
      if (size > LIMITS[kind.mediaType]) throw new DxError("input.invalid", { reason: "file-too-large", maxMb: LIMITS[kind.mediaType] / 1024 / 1024 });
      if (size === 0) throw new DxError("output.empty", { reason: "zero-bytes" });
      const fh = await open(tmp, "r+");
      await fh.sync();
      await fh.close();

      let dims: { width: number; height: number } | null = null;
      if (kind.mediaType === "image") {
        const headBytes = await readHead(tmp, 256 * 1024);
        dims = imageSize(headBytes, kind.mime);
      }
      const probed = kind.mediaType === "image" && dims ? null : await ffprobe(tmp);
      if (kind.mediaType !== "image" && probed && probed.durationUs === null && probed.codec === null)
        throw new DxError("input.invalid", { reason: "cannot-decode" });

      const hex = hash.digest("hex");
      const relativePath = `${hex.slice(0, 2)}/${hex}.${kind.ext}`;
      await mkdir(join(this.root, hex.slice(0, 2)), { recursive: true });
      await rename(tmp, join(this.root, relativePath));
      return {
        hash: `sha256:${hex}`,
        sizeBytes: size,
        relativePath,
        name,
        mime: kind.mime,
        mediaType: kind.mediaType,
        ext: kind.ext,
        width: dims?.width ?? probed?.width ?? null,
        height: dims?.height ?? probed?.height ?? null,
        durationUs: kind.mediaType === "image" ? null : probed?.durationUs ?? null,
        codec: probed?.codec ?? null,
      };
    } catch (err) {
      await rm(tmp, { force: true });
      throw err;
    }
  }

  async read(relativePath: string): Promise<Uint8Array> {
    return new Uint8Array(await readFile(this.pathOf(relativePath)));
  }
}

async function readHead(path: string, n: number): Promise<Uint8Array> {
  const fh = await open(path, "r");
  try {
    const buf = Buffer.alloc(n);
    const { bytesRead } = await fh.read(buf, 0, n, 0);
    return new Uint8Array(buf.subarray(0, bytesRead));
  } finally {
    await fh.close();
  }
}
