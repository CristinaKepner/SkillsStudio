// node scripts/directorx-assets/render-previews.mjs <prepared release> <output directory>
// Requires the vendor/directorx dependencies and Google Chrome (or CHROME_PATH).
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const vendor = resolve(here, "../../vendor/directorx");
const requireVendor = createRequire(join(vendor, "package.json"));
const [release, destination] = process.argv.slice(2);
if (!release || !destination) throw new Error("Expected the prepared release and a preview output directory");
const digest = data => createHash("sha256").update(data).digest("hex");
const original = await readFile(join(release, "index.json"));
const { entries } = JSON.parse(original);
const sourceIndexSha256 = digest(original);
if (sourceIndexSha256 !== "ab6fd61bb6ae6389f05b7c669698f64a91828d2afe25f84e42411a03bda2922e") throw new Error("Unexpected source release");
const bundle = await requireVendor("esbuild").build({
  entryPoints: [join(here, "preview-renderer.js")], bundle: true, format: "iife", write: false,
  nodePaths: [join(vendor, "node_modules")],
});
await mkdir(join(destination, "previews"), { recursive: true });
const browser = await requireVendor("playwright-core").chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }),
  args: ["--enable-unsafe-swiftshader", process.platform === "darwin" ? "--use-angle=metal" : "--use-angle=swiftshader", "--disable-background-timer-throttling"],
});
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const thumbnails = new Map(), rows = {};
  for (const entry of entries) {
    const sourceKey = JSON.stringify([entry.sha256, entry.kind === "interior", entry.kind === "terrain" && entry.sizeMeters]);
    let thumbnail = thumbnails.get(sourceKey);
    if (!thumbnail) {
      const data = await readFile(join(release, entry.file));
      if (digest(data) !== entry.sha256 || data.length !== entry.bytes) throw new Error("Invalid source: " + entry.id);
      const decoded = entry.kind === "terrain" ? gunzipSync(data) : data;
      if (entry.kind === "terrain" && digest(decoded) !== entry.meshSha256) throw new Error("Invalid terrain mesh: " + entry.id);
      const encoded = await page.evaluate(input => window.renderAsset(input), {
        encoded: decoded.toString("base64"), kind: entry.kind, size: entry.sizeMeters,
      }).catch(e => { throw new Error(entry.id + ": " + e.message); });
      const image = Buffer.from(encoded, "base64");
      if (image.toString("ascii", 8, 12) !== "WEBP") throw new Error("Browser did not produce WebP");
      const sha = digest(image);
      await writeFile(join(destination, "previews", sha + ".webp"), image);
      thumbnail = [sha, image.length];
      thumbnails.set(sourceKey, thumbnail);
      if (thumbnails.size % 200 === 0) console.log("Rendered", thumbnails.size);
    }
    rows[entry.id] = thumbnail;
  }
  const index = Buffer.from(JSON.stringify({ format: "directorx.cinemap-previews/1", sourceIndexSha256, entries: rows }) + "\n");
  const filename = digest(index) + ".json";
  await writeFile(join(destination, filename), index);
  console.log(JSON.stringify({ file: "preview-indexes/" + filename, sha256: digest(index), bytes: index.length, entries: Object.keys(rows).length }));
} finally {
  await browser.close();
}
