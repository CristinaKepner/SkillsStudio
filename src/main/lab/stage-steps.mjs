// What the person sees for each 3D tool the Director uses: a short Chinese step name instead of the
// tool's id. Lookups (discover/describe/page) are the Director reading its manual and stay hidden.

const LABELS = {
  previs_list: '看场次', previs_read: '看场景', previs_view_status: '看导演台',
  previs_reference_skill: '读复刻方法', previs_media_pick: '导入参考片',
  previs_reference_analyze: '分析参考片', previs_reference_status: '分析参考片', previs_reference_cancel: '停止分析',
  previs_reference_frame: '看原片画面', previs_reference_reconstruct: '搭白模场次',
  previs_reference_compare: '对照原片', previs_reference_compare_current: '对照原片',
  previs_object_add: '摆物件', previs_place_prop: '摆道具', previs_place_cloud_asset: '摆布景',
  previs_import_cinemap: '导入整套布景', previs_cinemap_catalog: '找布景', previs_cloud_assets: '找布景', previs_cloud_preview: '看布景',
  previs_object_transform: '挪位置', previs_object_inspect: '看物件', previs_mesh_inspect: '看物件', previs_mesh_edit: '改形状',
  previs_character_tier: '定白模精度', previs_character_reshape: '改体型',
  previs_pose_key: '摆姿势', previs_ik_constraints: '摆姿势', previs_joint_curves: '调动作', previs_joint_curves_read: '看动作',
  previs_rig_inspect: '看骨架', previs_surface_contact: '贴地',
  previs_camera_edit: '调机位', previs_multicam_edit: '调多机位', previs_light_edit: '布光', previs_environment_set: '调环境',
  previs_terrain_presets: '找地形', previs_terrain_inspect: '看地形', previs_edit_terrain: '改地形', previs_edit_construction: '搭建筑', previs_cancel_terrain: '停止改地形',
  previs_road_presets: '找道路', previs_draw_road: '铺路', previs_region_edit: '划区域', previs_stage_plan: '排走位', previs_stage_catalog: '找道具',
  previs_collision_check: '查穿模', previs_timeline_read: '看时间线', previs_timeline_edit: '改时间线',
  previs_align_dialogue: '对口型', previs_alignment_status: '对口型', previs_cancel_alignment: '停止对口型',
  previs_replan: '重排动作', previs_replan_status: '重排动作', previs_replan_preview: '重排动作', previs_replan_apply: '重排动作', previs_replan_cancel: '停止重排',
  previs_view_control: '操作导演台', previs_apply: '改场景', previs_preview: '出预览画面', previs_job_status: '出预览画面',
  previs_export: '导出', previs_shot_export: '导出镜头', previs_batch_start: '批量导出', previs_batch_status: '批量导出', previs_batch_control: '批量导出',
  previs_production_read: '看拍摄单', previs_production_card: '写拍摄单', previs_diagnostics: '查问题', previs_cancel: '停止',
};

/** Tools that change what is on the stage: the person should be watching while they run. */
const BUILDS = new Set(['previs_reference_reconstruct', 'previs_object_add', 'previs_place_prop', 'previs_place_cloud_asset',
  'previs_import_cinemap', 'previs_object_transform', 'previs_mesh_edit', 'previs_character_reshape', 'previs_pose_key',
  'previs_camera_edit', 'previs_light_edit', 'previs_environment_set', 'previs_edit_terrain', 'previs_edit_construction',
  'previs_draw_road', 'previs_apply', 'previs_stage_plan']);

/** The step name for a Director stage request (tool name or discover/describe/page), or null to hide it. */
export function stageStepLabel(name) {
  const n = String(name || '');
  if (!n.startsWith('previs_')) return null;
  return LABELS[n] || '操作 3D';
}

export const isBuildTool = (name) => BUILDS.has(String(name || ''));

const clip = (v, n = 80) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const okId = (v) => typeof v === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(v);

/** The chip the person sees for a stage selection: "光头老人 · 镜头 02". */
export function pointerLabel(sel) {
  if (!sel || !okId(sel.sceneId)) return '';
  const what = sel.object?.name ? clip(sel.object.name, 30) : sel.camera?.name ? `机位 ${clip(sel.camera.name, 24)}` : '';
  const shot = sel.shot?.name ? clip(sel.shot.name, 24) : '';
  return [what, shot || (!what ? clip(sel.sceneName, 30) : '')].filter(Boolean).join(' · ');
}

/** What the Director is told about a stage selection that came with the request ('' when none). */
export function stagePointer(sel) {
  if (!sel || !okId(sel.sceneId)) return '';
  const at = Number.isFinite(sel.timeUs) ? `，时间 ${Math.round(sel.timeUs / 1e5) / 10}s` : '';
  const parts = [`场次「${clip(sel.sceneName, 60)}」(sceneId ${sel.sceneId})${at}`];
  if (sel.shot && okId(sel.shot.id)) parts.push(`镜头「${clip(sel.shot.name, 40)}」(第 ${Number(sel.shot.index) || '?'} 镜，shotId ${sel.shot.id})`);
  if (sel.object && okId(sel.object.id)) parts.push(`${sel.object.kind === 'character' ? '人物' : '物件'}「${clip(sel.object.name, 40)}」(objectId ${sel.object.id})`);
  if (sel.camera && okId(sel.camera.id)) parts.push(`机位「${clip(sel.camera.name, 40)}」(cameraId ${sel.camera.id})`);
  return `\n\n（我在 3D 导演台里选中的：${parts.join('；')}。「这个」「它」「这里」指的就是它；改动只针对它，先读回现场再改。）`;
}
