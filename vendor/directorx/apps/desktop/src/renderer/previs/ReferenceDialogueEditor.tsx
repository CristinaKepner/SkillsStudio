import { useRef, useState } from "react";
import { parseReferenceSubtitles } from "../../shared/reference-subtitles";

export interface ReviewedLine {
  startUs: number;
  endUs: number;
  text: string;
  speaker?: string;
}
type Props = {
  lines: ReviewedLine[];
  cast: string[];
  source: string;
  duration: number;
  at(): number;
  seek(timeUs: number): void;
  setLines(lines: ReviewedLine[]): void;
  tr(zh: string, en: string): string;
};
export function ReferenceDialogueEditor({ lines, cast, source, duration, at, seek, setLines, tr }: Props) {
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(lines.length / 15)),
    current = Math.min(page, pages - 1);
  const update = (i: number, patch: Partial<ReviewedLine>) =>
    setLines(lines.map((line, index) => (i === index ? { ...line, ...patch } : line)));
  const importFile = async (input: File) => {
    try {
      const parsed = parseReferenceSubtitles(await input.text())
        .map((line) => ({
          ...line,
          startUs: Math.max(0, line.startUs),
          endUs: Math.min(duration, line.endUs),
        }))
        .filter((line) => line.startUs < line.endUs && line.text.trim());
      if (!parsed.length)
        throw new Error(
          tr("文件中没有落在视频时段内的有效字幕。", "No valid subtitles in the film's time range."),
        );
      setLines([...lines, ...parsed].sort((a, b) => a.startUs - b.startUs));
      setPage(0);
      setError("");
    } catch (err) {
      setError(String(err));
    }
  };
  return (
    <section className="ref-dialogue" data-testid="stage-reference-dialogue">
      <p>
        {source === "embedded"
          ? tr("已读取内嵌字幕，请核对角色与时间。", "Embedded subtitles loaded. Check speakers and timing.")
          : source === "speech"
            ? tr(
                "对白由本地音轨听写得到，请核对文字、角色和时间。",
                "Transcribed from the local audio. Review text, speakers and timing.",
              )
            : source === "ocr"
              ? tr(
                  "对白由画面字幕识别得到，请校对文字与时间。",
                  "Subtitles were read from the image. Review the wording and timing.",
                )
              : tr(
                  "可导入 SRT / VTT 字幕，也可以把视频停在台词开始的位置，再添加对白。",
                  "Import SRT / VTT subtitles, or pause the video where a line starts and add it there.",
                )}
      </p>
      <div className="ref-actions">
        <button onClick={() => file.current?.click()}>{tr("导入 SRT / VTT", "Import SRT / VTT")}</button>
        <input
          hidden
          ref={file}
          type="file"
          accept=".srt,.vtt"
          onChange={(e) => {
            const selected = e.target.files?.[0];
            if (selected) void importFile(selected);
            e.target.value = "";
          }}
        />
        <button
          onClick={() => {
            const startUs = Math.min(Math.max(0, at()), Math.max(0, duration - 1000));
            setLines([...lines, { startUs, endUs: Math.min(startUs + 2e6, duration), text: "" }]);
            setPage(Math.floor(lines.length / 15));
          }}
        >
          {tr("添加对白", "Add dialogue")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {lines.slice(current * 15, current * 15 + 15).map((line, row) => {
        const i = current * 15 + row;
        return (
          <div className="ref-line" key={i}>
            <div className="ref-fields">
              {(["startUs", "endUs"] as const).map((field, k) => (
                <label key={field}>
                  {k ? tr("结束秒", "End s") : tr("起始秒", "Start s")}
                  <input
                    type="number"
                    min={0}
                    max={duration / 1e6}
                    step=".001"
                    value={line[field] / 1e6}
                    onChange={(e) => {
                      if (Number.isFinite(e.target.valueAsNumber))
                        update(i, { [field]: Math.round(e.target.valueAsNumber * 1e6) });
                    }}
                  />
                </label>
              ))}
              <label>
                {tr("说话人", "Speaker")}
                <select
                  value={line.speaker ?? ""}
                  onChange={(e) => update(i, { speaker: e.target.value || undefined })}
                >
                  <option value="">{tr("旁白 / 未分配", "Narration / unassigned")}</option>
                  {cast.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
            </div>
            <textarea
              aria-label={tr("对白文字", "Dialogue text")}
              value={line.text}
              rows={2}
              onChange={(e) => update(i, { text: e.target.value })}
            />
            <div className="ref-actions">
              <button onClick={() => seek(line.startUs)}>{tr("定位原片", "Seek film")}</button>
              <button onClick={() => setLines(lines.filter((_, index) => index !== i))}>
                {tr("移除对白", "Remove line")}
              </button>
            </div>
          </div>
        );
      })}
      {pages > 1 && (
        <div className="ref-actions">
          <button disabled={!current} onClick={() => setPage(current - 1)}>
            ←
          </button>
          <output>
            {current + 1} / {pages}
          </output>
          <button disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>
            →
          </button>
        </div>
      )}
    </section>
  );
}
