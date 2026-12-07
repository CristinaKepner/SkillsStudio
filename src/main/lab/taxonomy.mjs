// The library's fixed vocabulary. Labels outside it are dropped, so filters stay small and stable.
// `stage` ties a skill to a station of the Lab pipeline, which is how the Lab agent picks skills
// for director planning, shot planning, camera, lighting, sound, generation and the edit.
export const TAXONOMY = {
  use: { zh: '用途', values: ['广告', '产品展示', '品牌片', '短剧', '叙事短片', 'MV', 'Vlog', '社媒爆款', '教程解说', '纪录', '游戏', '动画', '口播数字人'] },
  craft: { zh: '工艺', values: ['导演规划', '镜头规划', '运镜', '构图', '光效', '色彩', '表演', '转场', '节奏剪辑', '声音', '字幕图形', '特效', '一致性'] },
  look: { zh: '风格', values: ['写实电影', '动漫', '3D', '手绘插画', '复古胶片', '赛博科幻', '国风水墨', '定格黏土', '极简'] },
  pipe: { zh: '管线', values: ['文生视频', '图生视频', '首尾帧', '多参考', '视频参考', '逐镜关键帧', '音频驱动'] },
  stage: { zh: '管线环节', values: ['director', 'shots', 'camera', 'lighting', 'sound', 'generate', 'edit'] },
};
export const STAGE_ZH = { director: '导演规划', shots: '镜头规划', camera: '运镜', lighting: '光效', sound: '声音', generate: '生成', edit: '剪辑合成' };

export function cleanLabels(l) {
  const out = {};
  for (const [k, t] of Object.entries(TAXONOMY)) out[k] = [...new Set((Array.isArray(l?.[k]) ? l[k] : []).filter((v) => t.values.includes(v)))].slice(0, 4);
  return out;
}
