// "搭世界" without a Director turn: each place becomes one scene imported from the cloud scene
// library (Cinemap templates), and the cast stands in the first place, facing its camera.
// Pure helpers; the Lab's IPC runs the stage calls (scene switches revoke a tool session).

/** Words people use for a place → the library's template ids, best first. */
const HINTS = [
  [/酒馆|酒吧|饭馆|餐馆|餐厅|饭店|食堂|面馆|小吃|restaurant|bar|pub|diner/i, ['in_room_restaurant', 'in_room_cafe']],
  [/咖啡|茶馆|茶室|cafe|coffee/i, ['in_room_cafe', 'in_room_restaurant']],
  [/客厅|家里|家中|公寓|住所|起居|living|home|apartment/i, ['in_room_living']],
  [/卧室|房间|寝室|宿舍|bedroom/i, ['in_room_bedroom']],
  [/厨房|kitchen/i, ['in_room_kitchen']],
  [/卫生间|浴室|洗手间|厕所|bathroom/i, ['in_room_bathroom']],
  [/办公|公司|工位|写字楼|office/i, ['in_room_office', 'in_room_meeting']],
  [/会议|开会|meeting/i, ['in_room_meeting']],
  [/教室|学校|课堂|班级|classroom|school/i, ['in_room_classroom']],
  [/医院|病房|诊所|hospital|ward/i, ['in_room_ward']],
  [/健身|体育馆|gym/i, ['in_room_gym']],
  [/便利店|商店|超市|小卖部|店铺|shop|store/i, ['in_room_store']],
  [/小镇|镇上|主街|街道|街头|街区|town|street/i, ['city_american_small_town', 'cliff_town']],
  [/上海|外滩|都市|城市|大城市|市中心|city|downtown/i, ['city_shanghai', 'city_american_small_town']],
  [/海崖|悬崖|崖边|cliff/i, ['cliff_town']],
  [/战场|古战|遗迹|废墟|battle|ruins/i, ['fa_battlefield_ruins']],
  [/废土|末日|荒原|wasteland/i, ['scifi_wasteland']],
  [/月球|月面|moon/i, ['scifi_moon_base']],
  [/火星|mars/i, ['scifi_mars_canyon']],
  [/冰川|雪山|雪原|glacier|snow/i, ['glacier_valley']],
  [/浮空|天空|仙境|空岛|sky/i, ['fa_sky_archipelago']],
  [/森林|树林|林中|密林|forest|woods/i, ['forest_lake']],
  [/湖心|小岛|岛上|island/i, ['lake_island', 'volcanic_island']],
  [/火山|volcan/i, ['volcanic_island']],
  [/湖|lake/i, ['forest_lake', 'lake_island']],
  [/海边|海滩|海岸|沙滩|beach|coast|sea/i, ['coast', 'cliff_town']],
  [/峡湾|fjord/i, ['fjord']],
  [/沙漠|戈壁|desert/i, ['desert_canyon', 'desert_oasis']],
  [/绿洲|oasis/i, ['desert_oasis']],
  [/峡谷|大峡谷|canyon/i, ['grand_canyon', 'desert_canyon']],
  [/梯田|山村|寨子/i, ['rural_terraced_valley']],
  [/农田|田野|农场|乡村|村庄|村子|farm|village/i, ['farm_plain', 'rural_bocage']],
  [/草原|平原|plains|prairie/i, ['rural_great_plains', 'farm_plain']],
  [/河边|河谷|小河|江边|river/i, ['river_valley', 'water_delta']],
  [/湿地|沼泽|wetland|marsh/i, ['water_wetland']],
  [/峰林|喀斯特|桂林/i, ['karst_peaks']],
  [/温泉|地热|hot spring/i, ['geothermal_valley']],
];

const bigrams = (s) => { const t = String(s || '').replace(/\s+/g, ''); const out = new Set(); for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2)); return out; };

/** The best importable template for one place, or null; score > 0 only for a real match. */
export function matchTemplate(place, entries) {
  const usable = (entries || []).filter((e) => e && e.importable !== false && /^[a-z0-9][a-z0-9_-]*$/.test(String(e.id)));
  const text = `${place?.name || ''} ${place?.look || ''}`;
  for (const [re, ids] of HINTS) {
    if (!re.test(text)) continue;
    const hit = ids.map((id) => usable.find((e) => e.id === id)).find(Boolean);
    if (hit) return { entry: hit, score: 10 };
  }
  // Otherwise the template whose name and description share the most two-character pieces.
  const want = bigrams(text);
  let best = null;
  for (const e of usable) {
    const have = bigrams(`${e.name} ${e.description || ''}`);
    let score = 0;
    for (const g of want) if (have.has(g)) score += /^[\x00-\x7f]+$/.test(g) ? 0.2 : 1;
    if (score > (best?.score || 0)) best = { entry: e, score };
  }
  return best && best.score >= 1 ? best : null;
}

/** A short list of templates for a model to choose from (id, name, kind, one line). */
export const catalogLines = (entries) => (entries || []).filter((e) => e.importable !== false)
  .map((e) => `${e.id}｜${e.name}｜${e.kind}｜${String(e.description || '').replace(/已补回.*?散布。|缺少.*?散布。/g, '').slice(0, 40)}`).join('\n');

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vec = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

/**
 * Where n people stand: side by side around what the scene's camera looks at, about 1.2 m apart,
 * across the camera's view. Without a camera, around the origin.
 */
export function castPositions(scene, n, { open = false } = {}) {
  const cam = (scene?.cameras || [])[0];
  const position = vec(cam?.position) ? cam.position : null;
  const aim = vec(cam?.target) ? cam.target : [0, 0, 0];
  const target = open ? openSpot(scene, aim) : aim;
  let right = [1, 0, 0];
  if (position) {
    const f = sub(target, position);
    const len = Math.hypot(f[0], f[2]);
    if (len > 1e-6) right = [-f[2] / len, 0, f[0] / len];
  }
  return Array.from({ length: n }, (_, i) => {
    const k = (i - (n - 1) / 2) * 1.2;
    return [target[0] + right[0] * k, target[1], target[2] + right[2] * k].map((x) => Math.round(x * 1000) / 1000);
  });
}

/** A readable reason for a failed import. The library arrives through the preview address's links
 *  (built into released apps); a source run without one, and no OSS read key, cannot reach it. */
export function importProblem(text) {
  const t = String(text || '');
  if (/只读凭据|read credentials/i.test(t)) return '云布景库没有下载地址：在「设置 › 生成」里填好预览地址后再试（发布版已内置）';
  if (/not published|不在已发布/i.test(t)) return '这套布景还没发布到云端';
  if (/连不上|unreachable|network|fetch failed|ENOTFOUND|ECONN|timeout/i.test(t)) return '下载布景时网络不通，稍后再试';
  return t.replace(/\s+/g, ' ').slice(0, 120);
}

/** Ground, terrain and floor slabs: what people stand on, so touching them is not a clash. */
export function isFloorObject(o) {
  const [x, y, z] = Array.isArray(o?.size) ? o.size : [0, 0, 0];
  return o?.kind === 'ground' || /terrain|ground|地形|地面/i.test(`${o?.assetId || ''} ${o?.name || ''}`)
    || (o?.kind === 'box' && Math.abs(y) < 0.3 && Math.max(Math.abs(x), Math.abs(z)) > 8);
}

/** Spots to try for one person, nearest first: the planned spot, then rings of 2, 4 and 7 m around it. */
export function fallbackSpots(spot) {
  const out = [spot];
  for (const r of [2, 4, 7]) for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    out.push([spot[0] + Math.cos(a) * r, spot[1], spot[2] + Math.sin(a) * r].map((v) => Math.round(v * 1000) / 1000));
  }
  return out;
}

/**
 * What to do after a clash scan of a freshly placed person: lift them out of the ground they sank
 * into, move to the next spot when they stand inside something else, or keep them.
 * events: previs_collision_check events for this person; floors: ids of ground/terrain objects.
 */
export function settleMove(events, floors) {
  const hits = (events || []).filter((e) => e && e.kind !== 'actor-self');
  const others = hits.filter((e) => !floors.has(e.objectId));
  if (others.length) return { move: true };
  const sink = Math.max(0, ...hits.map((e) => Number(e.peakDepthM) || 0));
  return sink > 0 ? { lift: Math.min(3, sink + 0.03) } : { ok: true };
}

const centre = (o) => (Array.isArray(o?.transform?.position) ? o.transform.position : Array.isArray(o?.position) ? o.position : null);
/** An object's footprint as a circle on the ground: its centre and half its larger side. */
const footprint = (o) => { const c = centre(o); const [x, , z] = Array.isArray(o?.size) ? o.size : [1, 1, 1]; return c && { x: c[0], z: c[2], r: Math.max(Math.abs(x), Math.abs(z)) / 2 }; };

/**
 * The nearest open spot to `around` (x, z): the first point on rings of 0–30 m that is at least
 * `clear` metres from the edge of every non-floor object's footprint (houses, trees, cars, water),
 * else the most open point found. Sets are full of hollow buildings a clash check cannot see from inside.
 */
export function openSpot(scene, around, { clear = 1.5 } = {}) {
  const things = (scene?.objects || []).filter((o) => !isFloorObject(o) && o.kind !== 'character' && o.kind !== 'group').map(footprint).filter(Boolean);
  const room = (x, z) => things.reduce((m, f) => Math.min(m, Math.hypot(f.x - x, f.z - z) - f.r), Infinity);
  let best = null;
  for (let r = 0; r <= 30; r += 2) {
    const n = r ? 16 : 1;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = around[0] + Math.cos(a) * r, z = around[2] + Math.sin(a) * r;
      const free = room(x, z);
      if (free >= clear) return [x, around[1], z].map((v) => Math.round(v * 1000) / 1000);
      if (!best || free > best.free) best = { x, z, free };
    }
  }
  return [best.x, around[1], best.z].map((v) => Math.round(v * 1000) / 1000);
}
