import "./frame-rate-control.css";

const commonRates = [12, 24, 25, 30, 48, 50, 60];
const otherRates = Array.from({ length: 60 }, (_, index) => index + 1).filter(rate => !commonRates.includes(rate));

/** One persisted scene rate controls editing, preview sampling and video encoding. */
export function FrameRateControl({ value, language, disabled, onChange, testId, output = false }: {
  value: number; language: string; disabled?: boolean; output?: boolean; testId: string;
  onChange(value: number): void;
}) {
  const zh = language === "zh";
  const label = output ? (zh ? "成片帧率" : "Output FPS") : (zh ? "帧率" : "FPS");
  return <label className="stage-frame-rate" title={zh
    ? "时间线、预演和导出使用同一帧率；更改后动作时长保持不变。"
    : "Timeline, preview and export share this rate; changing it keeps action durations unchanged."}>
    <span>{label}</span>
    <select aria-label={output ? (zh ? "成片帧率" : "Output frame rate") : (zh ? "时间线帧率" : "Timeline frame rate")}
      data-testid={testId} data-stage-history="true" value={value} disabled={disabled} onChange={event => onChange(Number(event.target.value))}>
      {commonRates.map(rate => <option key={rate} value={rate}>{rate} fps</option>)}
      <optgroup label={zh ? "其他帧率" : "Other frame rates"}>
        {otherRates.map(rate => <option key={rate} value={rate}>{rate} fps</option>)}
      </optgroup>
    </select>
  </label>;
}
