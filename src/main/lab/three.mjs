// What a 3D experiment was started with: replicate a long-video case from the Skill Library, or
// build a world of places and people. Kept on the experiment as p.three; the Director reads it in
// its digest and builds the stage with the 3D tools (previs_*). Pure functions, no I/O.

export const THREE_PACK = '3d-long-video';
export const THREE_STYLES = ['写实电影', '动画', '水墨', '黏土'];

const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const named = (v, max) => list(v, max).map((x) => ({ name: clean(x?.name, 40), look: clean(x?.look, 200) })).filter((x) => x.name);

/** The person's choices from the 3D pages, cleaned and bounded. Throws on an unusable request. */
export function threeSpec(a = {}) {
  const mode = a.mode === 'world' ? 'world' : 'replicate';
  const story = clean(a.story, 1000);
  const style = clean(a.style, 40);
  const duration = Number(a.duration) > 0 ? Math.max(5, Math.min(600, Math.round(Number(a.duration)))) : null;
  const ratio = ['16:9', '9:16', '1:1'].includes(a.ratio) ? a.ratio : '16:9';
  if (mode === 'replicate') {
    const id = String(a.caseId || '');
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(id)) throw new Error('选一条 3D 长视频案例。');
    const roles = list(a.roles, 24).map((r) => ({ from: clean(r?.from, 120), to: clean(r?.to, 120) })).filter((r) => r.from);
    const scene = { from: clean(a.scene?.from, 200), to: clean(a.scene?.to, 200) };
    return { mode, case: id, story, roles, scene, style, duration };
  }
  const places = named(a.places, 12);
  if (!places.length && !story) throw new Error('写一句话，或者至少加一个地点。');
  const people = named(a.people, 12);
  const setting = list(a.setting, 12).map((x) => clean(x, 40)).filter(Boolean);
  return { mode, story, places, people, setting, style, duration, ratio };
}

export const swaps = (t) => [
  ...t.roles.map((r) => `${r.from} → ${r.to || '（未定）'}`),
  ...(t.scene?.from || t.scene?.to ? [`场景：${t.scene.from || '原片场景'} → ${t.scene.to || '（未定）'}`] : []),
  ...(t.style ? [`画风：${t.style}`] : []),
].join('；');
const names = (xs) => xs.map((x) => (x.look ? `${x.name}（${x.look}）` : x.name)).join('；');

/** Seconds per segment of a whole-film case (equal segments; the last one takes what is left). */
export const segmentSeconds = (t) => (t?.full ? Math.max(1, Math.round(t.full.seconds / Math.max(1, t.full.segments))) : null);

/** One paragraph for the Director's project digest (empty for an ordinary experiment). */
export function threeDigest(p) {
  const t = p?.three;
  if (!t) return '';
  if (t.mode === 'replicate') {
    const ref = t.reference ? `参考白模视频：实验文件夹 reference/${t.reference}；previs_media_pick 选视频时会直接导入宿主准备好的片段（不弹文件框）。` : '参考白模视频还没准备好，需要时用 previs_media_pick 请用户选文件。';
    const full = t.full ? `整片白模：${t.full.seconds}s，${t.full.segments} 段（每段约 ${segmentSeconds(t)} 秒），${t.full.shots} 镜。` : '';
    const built = (t.segments || []).length ? `已搭好：${t.segments.map((x) => `第 ${x.segment} 段 → 场次「${x.name}」（${x.shots} 镜、${x.seconds} 秒）`).join('；')}。这些场次由宿主按本地分析自动重建，人物暂按「镜头 n · 角色 m」命名，需要你逐镜检查、按原片修走位和相对位置、合并同一个人。` : '';
    const how = '自己搭一段的做法：previs_media_pick（kind: video）导入 → previs_reference_analyze（vision:false）→ previs_reference_status 直到 succeeded → 按 previs_reference_skill 只取这一段的镜头写 plan → previs_reference_reconstruct 建新场次 → previs_view_control {action:"scene", to:新场次ID} 切过去给用户看。';
    return `3D 复刻：案例 [${t.case}] ${t.title || ''}。${full}${ref}${built}${how}照原片保留：人物动作和姿态、走位和相对位置、运镜、节奏和切点；只换外观。用户的替换：${swaps(t) || '（还没填，沿用原片）'}。\n`;
  }
  const built = (t.worldScenes || []).length ? `已搭好（宿主从云端布景库导入，场次已按地点改名）：${t.worldScenes.map((x) => `「${x.place}」→ 场次 ${x.sceneId}（布景 ${x.templateName}）`).join('；')}${t.people?.length ? `；人物都先放在第一个地点` : ''}。改某个场次前先用 previs_view_control {action:"scene", to} 切过去。` : '';
  return `3D 世界：${t.story ? `${t.story}。` : ''}地点（每个地点一个场次）：${names(t.places) || '（还没定，按描述决定）'}；人物（所有地点共用）：${names(t.people) || '（还没加）'}；设定：${t.setting.join('、') || '（无）'}${t.style ? `；画风：${t.style}` : ''}。${built}\n`;
}

/** The first message to the Director after the experiment is created: build the stage, no video. */
export function threeKickoff(p) {
  const t = p?.three;
  if (!t) return '';
  if (t.mode === 'replicate') {
    const ref = t.reference
      ? `用 previs_media_pick（kind: video）导入 reference/${t.reference}（会直接导入这条，不用我选）`
      : `参考视频没准备好${t.referenceError ? `（${t.referenceError}）` : ''}，用 previs_media_pick 请我选一个参考视频`;
    return `在 3D 里复刻「${t.title || t.case}」：先读 previs_reference_skill 和案例技能 [${t.case}] 的分镜与空间锚点，再${ref}，分析后在新场次里重建成可编辑的白模场景${t.full ? `。这是整片（${t.full.seconds} 秒、${t.full.segments} 段、${t.full.shots} 镜）：先只重建第 1 段（约 10 秒），给我看过再继续后面的段` : ''}。动作、走位、运镜、节奏和切点照原片。${swaps(t) ? `角色和场景按我的替换命名：${swaps(t)}。` : ''}重建完用 previs_collision_check 逐镜查穿模，修掉明显的问题，再告诉我每一镜的情况。这一步不生成视频。`;
  }
  return `在 3D 里搭这个世界${t.story ? `：${t.story}` : ''}。${t.places.length ? `地点：${names(t.places)}` : '先按描述定下 2–4 个地点'}，每个地点建一个场次，优先在云端布景库（previs_cinemap_catalog、previs_cloud_assets）里找相近的整套布景导入，没有就用空白地形和物件搭。3D 工具只能改当前打开的场次：建好新场次后，用 previs_view_control 的 {action:"scene", to:场次ID} 切过去再往里放东西。${t.people.length ? `人物：${names(t.people)}，先放进他们第一次出场的地点。` : ''}${t.setting.length ? `设定：${t.setting.join('、')}。` : ''}${t.style ? `画风：${t.style}。` : ''}搭好后告诉我每个场次里有什么。这一步不生成视频。`;
}

/** The one line the chat shows for the kickoff (the director gets threeKickoff). */
export function threeKickoffShown(p) {
  const t = p?.three;
  if (!t) return '';
  if (t.mode === 'replicate') {
    const name = String(t.title || t.case).replace(/ ?白模轨迹.*$/, '').replace(/（全片白模）$/, '').replace(/^Flova · /, '');
    return t.full ? `在 3D 里复刻「${name}」，先搭第 1 段` : `在 3D 里复刻「${name}」`;
  }
  const where = t.places.map((x) => x.name).join('、');
  return where ? `在 3D 里搭世界：${where}` : `在 3D 里搭世界：${String(t.story).slice(0, 30)}`;
}
