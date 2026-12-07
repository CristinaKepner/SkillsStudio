export interface ReferenceSubtitle {
  startUs: number;
  endUs: number;
  text: string;
}

function timestamp(value: string): number {
  const fields = value.replace(",", ".").split(":").map(Number);
  return Math.round(fields.reduce((sum, field) => sum * 60 + field, 0) * 1e6);
}

/** Parse text tracks, preserving line breaks including bilingual subtitles. */
export function parseReferenceSubtitles(text: string): ReferenceSubtitle[] {
  const cues: ReferenceSubtitle[] = [];
  for (const block of text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n/)) {
    const lines = block.split("\n");
    const time = /^(\d+(?::\d{2}){1,2}[,.]\d{1,3})\s*-->\s*(\d+(?::\d{2}){1,2}[,.]\d{1,3})(?:\s.*)?$/;
    const index = lines.findIndex((line) => time.test(line.trim()));
    if (index < 0) continue;
    const match = lines[index]!.trim().match(time)!;
    const content = lines
      .slice(index + 1)
      .join("\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .trim();
    const startUs = timestamp(match[1]!),
      endUs = timestamp(match[2]!);
    if (endUs > startUs && content) cues.push({ startUs, endUs, text: content });
  }
  return cues.sort((a, b) => a.startUs - b.startUs);
}
