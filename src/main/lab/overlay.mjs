export const OVERLAY_PLACEMENTS = ['auto', 'top-left', 'top-center', 'top-right', 'center-left', 'center', 'center-right', 'bottom-left', 'bottom-center', 'bottom-right'];

const properties = {
  brief: { type: 'string', maxLength: 4000, description: 'Purpose and graphics to add over the base. Do not recreate or replace the base picture.' },
  text: { type: 'string', maxLength: 2000, description: 'Exact on-screen text, in the requested language. Empty for graphics without text.' },
  placement: { type: 'string', enum: OVERLAY_PLACEMENTS, description: 'Anchor within the displayed base frame. Auto lets the animator choose an unobtrusive position.' },
  start: { type: 'number', minimum: 0, description: 'Start in seconds relative to this shot.' },
  end: { type: 'number', minimum: 0, description: 'End in seconds relative to this shot. Must exceed start and not exceed shot.seconds.' },
  style: { type: 'string', maxLength: 2000, description: 'Visual treatment, palette, typography and areas to keep clear. Empty lets the animator follow the film style.' },
  animation: { type: 'string', maxLength: 2000, description: 'Entrance, motion and exit within the specified time window. Empty lets the animator choose.' },
};

export const OVERLAY_SCHEMA = {
  anyOf: [
    { type: 'null' },
    { type: 'object', additionalProperties: false, required: Object.keys(properties), properties },
  ],
};

export function parseOverlay(value, seconds) {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !(k in properties))) throw Error('Remotion 图层须为结构化需求，移除时使用 null。');
  const out = {};
  for (const k of ['brief', 'text', 'style', 'animation']) {
    if (typeof value[k] !== 'string' || value[k].length > properties[k].maxLength) throw Error(`Remotion ${k} 须为 ${properties[k].maxLength} 字以内的文字。`);
    out[k] = value[k].trim();
  }
  if (!out.brief && !out.text) throw Error('请填写动画内容或显示文字。');
  if (!OVERLAY_PLACEMENTS.includes(value.placement)) throw Error('请选择有效的 Remotion 图层位置。');
  if (![value.start, value.end].every(Number.isFinite) || value.start < 0 || value.end <= value.start || value.end > seconds || Math.round(value.end * 24) <= Math.round(value.start * 24)) throw Error(`Remotion 图层时间须满足 0 ≤ 开始 < 结束 ≤ 分镜时长 ${seconds} 秒。`);
  return { brief: out.brief, text: out.text, placement: value.placement, start: value.start, end: value.end, style: out.style, animation: out.animation };
}

export const overlayKey = value => JSON.stringify(value ? Object.fromEntries(Object.keys(properties).map(k => [k, value[k]])) : null);
export const overlayPending = (shot, clip) => !!shot.overlay && (overlayKey(clip?.overlay?.spec) !== overlayKey(shot.overlay) || !!clip?.stale);

export function upgradeOverlay(value, seconds) {
  if (typeof value !== 'string') return value || null;
  return value.trim() ? { brief: value.trim(), text: '', placement: 'auto', start: 0, end: seconds, style: '', animation: '' } : null;
}
