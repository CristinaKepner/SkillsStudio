import { useEffect, useRef, useState } from "react";
import { DEFAULT_ATMOSPHERE, STAGE_WEATHER, evaluateAtmosphere, type StageAtmosphere, type StageWeather } from "@dx/previs";
import "./atmosphere-panel.css";

type Tr = (zh: string, en: string) => string;
const weatherNames: Record<StageWeather, [string, string]> = {
  clear: ["晴", "Clear"], cloudy: ["多云", "Cloudy"], overcast: ["阴", "Overcast"], rain: ["雨", "Rain"],
  storm: ["雷雨", "Storm"], snow: ["雪", "Snow"], fog: ["雾", "Fog"],
};
const clockText = (hour: number) => {
  const minutes = Math.round(hour * 60) % 1440;
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, "0")).join(":");
};
type SliderKey = "hour" | "amount" | "windSpeed" | "windHeading" | "wetness" | "snowCover" | "mist";
export function AtmospherePanel({ saved, draft, revision, onPreview, onCommit, tr }: {
  saved?: StageAtmosphere; draft?: StageAtmosphere; revision: number;
  onPreview(value?: StageAtmosphere): void; onCommit(value: StageAtmosphere): Promise<boolean>; tr: Tr;
}) {
  const initial = saved ?? DEFAULT_ATMOSPHERE, settings = draft ?? initial;
  const [pending, setPending] = useState(false);
  const buffered = useRef<StageAtmosphere | undefined>(undefined);
  const callbacks = useRef({ onPreview }); callbacks.current = { onPreview };
  useEffect(() => { buffered.current = undefined; }, [revision]);
  useEffect(() => () => { callbacks.current.onPreview(); }, []);
  function discard() { buffered.current = undefined; onPreview(); }
  async function apply(next: StageAtmosphere) {
    buffered.current = undefined;
    if (JSON.stringify(next) === JSON.stringify(initial)) { discard(); return; }
    onPreview(next); setPending(true);
    try { await onCommit(next); } finally { discard(); setPending(false); }
  }
  function finish() { if (buffered.current) void apply(buffered.current); }
  function slider(key: SliderKey, label: string, value: number, display: string, max: number, step: number) {
    return <label className="stage-atmosphere-slider">
      <span>{label}</span><output>{display}</output>
      <input type="range" data-testid={`stage-atmosphere-${key}`} aria-label={label} min={0} max={max} step={step}
        value={value} onChange={e => {
          const next = { ...settings, [key]: Number(e.currentTarget.value) };
          buffered.current = next; onPreview(next);
        }} onPointerUp={finish} onKeyUp={e => { if (e.key !== "Escape") finish(); }} onBlur={finish}
        onPointerCancel={discard} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); discard(); } }} />
    </label>;
  }
  const percentage = (n: number) => `${Math.round(n * 100)}%`;
  const result = evaluateAtmosphere(settings, 0);
  return <fieldset className="stage-atmosphere" disabled={pending}>
    <label><input type="checkbox" data-testid="stage-atmosphere-enable" checked={settings.enabled}
      onChange={e => void apply({ ...settings, enabled: e.currentTarget.checked })} />
      {tr("昼夜与天气", "Daylight and weather")}</label>
    {result && <>
      <div className="stage-daylight-presets" role="group" aria-label={tr("自然光预设","Daylight presets")}>
        {([[6, tr("清晨","Dawn")], [12,tr("正午","Noon")], [15,tr("午后","Afternoon")], [18,tr("黄昏","Dusk")]] as const).map(([hour,name]) =>
          <button key={hour} type="button" className="btn secondary sm" aria-pressed={settings.hour===hour} onClick={()=>void apply({...settings,hour})}>{name}</button>)}
      </div>
      {slider("hour", tr("开场时刻", "Starting time"), settings.hour, clockText(settings.hour), 24, .25)}
      <label className="stage-field"><span>{tr("时钟", "Clock")}</span>
        <select value={settings.hoursPerSecond} onChange={e => void apply({ ...settings, hoursPerSecond: +e.currentTarget.value })}>
          {Array.from(new Set([0, 1/60, .25, 1, settings.hoursPerSecond])).sort((a,b)=>a-b).map(rate =>
            <option key={rate} value={rate}>{rate ? `${+(rate*60).toFixed(2)} ${tr("分钟 / 秒", "min / sec")}` : tr("固定", "Fixed")}</option>)}
        </select></label>
      <label className="stage-field"><span>{tr("天气", "Weather")}</span>
        <select data-testid="stage-atmosphere-weather" value={settings.weather} onChange={e => void apply({ ...settings, weather: e.currentTarget.value as StageWeather })}>
          {STAGE_WEATHER.map(id => <option key={id} value={id}>{tr(...weatherNames[id])}</option>)}
        </select></label>
      {settings.weather !== "clear" && slider("amount", tr("天气强度", "Weather intensity"), settings.amount, percentage(settings.amount), 1, .01)}
      <label className="stage-field"><span>{tr("远景", "Backdrop")}</span>
        <select value={settings.backdrop} onChange={e => void apply({ ...settings, backdrop: e.currentTarget.value as StageAtmosphere["backdrop"] })}>
          <option value="open">{tr("开阔天空", "Open sky")}</option><option value="hills">{tr("远山", "Hills")}</option>
          <option value="city">{tr("城市天际线", "City skyline")}</option>
        </select></label>
      <details><summary>{tr("风与地表", "Wind and surfaces")}</summary>
        {slider("windSpeed", tr("风速", "Wind speed"), settings.windSpeed, `${settings.windSpeed} m/s`, 30, .5)}
        {slider("windHeading", tr("风吹向（北为 0°）", "Wind toward (0° north)"), settings.windHeading, `${settings.windHeading}°`, 360, 5)}
        {([["wetness", tr("地表湿润", "Wet ground"), result.wetness], ["snowCover", tr("地表积雪", "Snow cover"), result.snowCover],
          ["mist", tr("雾浓度", "Mist"), result.mist]] as const).map(([key,label,value]) =>
          <div key={key}>{slider(key,label,value,percentage(value),1,.01)}
            {settings[key] !== undefined && <button type="button" className="btn secondary sm"
              onClick={() => { const next = { ...settings }; delete next[key]; void apply(next); }}>
              {tr("跟随天气", "Follow weather")}</button>}</div>)}
      </details>
    </>}
  </fieldset>;
}
