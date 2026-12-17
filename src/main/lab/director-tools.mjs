import Ajv from 'ajv';
import { agentTools } from '../agent-tools.mjs';
import { AGENT_SCHEMA, PLAN_SCHEMA, PLAN_STAGES, STAGE_AGENT_SCHEMA } from './schema.mjs';
import { createStageTurn } from './stage-agent.mjs';
import { continuityIssues } from './continuity.mjs';
import { insights } from './recommend.mjs';

const object = (properties, required = Object.keys(properties)) =>
  ({ type: 'object', properties, required, additionalProperties: false });
const string = { type: 'string' };
const n = { type: 'integer', minimum: 1 };
const fields = AGENT_SCHEMA.properties;

// Bind the project on the host. The model cannot choose an experiment, run
// generation, or call arbitrary Lab IPC. Plan submissions commit their pending edits before returning a receipt.
export function directorTools({ project, planning, catalog, readSkill, digest, signal, stage, onStage,
  confirmStageImages, canSearch, onTool, previewShot }) {
  const turn = { ask: null, ledger: [], edits: [], proposals: [], search: [], usedStage: false };
  const common = agentTools({
    catalog: () => catalog, readSkill, digest,
    call: async name => {
      if (name === 'lab:get') return project;
      if (name === 'lab:continuity') return continuityIssues(project.plan);
      if (name === 'lab:insights') return insights(project);
      throw Error('Project tool unavailable');
    },
  });
  const tools = common.filter(t => t.name === 'skills_search' || (readSkill && t.name === 'skill_read'));
  const add = (name, description, inputSchema, run) => tools.push({ name, description, inputSchema, run });
  const open = common.find(t => t.name === 'lab_open');
  add('lab_open', '读取当前项目的规划、素材、生成状态和连续性检查。', object({}), () => open.run({ id: project.id }));
  const queue = (type, data = {}) => {
    turn.edits.push({ type, ...data });
    return '本轮结束时应用。';
  };
  if (planning) {
    const stages = planning.required ? [planning.required] : PLAN_STAGES;
    add('lab_plan_context', '读取完整规划规则、素材、技能配方、需求账本和当前规划，包含本轮待应用的修改。', object({}),
      () => planning.context(turn));
    add('lab_submit_plan', '提交并保存完整规划。stage 只在最外层，plan 只能包含 director 和 shots。必填 plan.director.forbidVideoModel（布尔值）。首次 stage=director，局部重做也传完整规划，只应用指定环节。',
      object({ stage: { type: 'string', enum: stages }, plan: PLAN_SCHEMA }), async ({ stage, plan }) => {
        const saved = await planning.submit(turn, stage, plan);
        Object.assign(project, saved);
        turn.edits.length = 0;
        turn.ledger.length = 0;
        turn.planRejected = false;
        turn.planned = true;
        return { saved: true, stage, title: saved.title, shots: saved.plan.shots.length,
          seconds: saved.plan.shots.reduce((sum, shot) => sum + shot.seconds, 0) };
      });
  }
  add('lab_set_brief', '更新需求、时长（秒）或画幅。', { ...object({ brief: string, duration: { type: 'number', minimum: 1 }, ratio: string }, []), minProperties: 1 },
    args => queue('set_brief', { fields: JSON.stringify(args) }));
  add('lab_add_skill', '将技能库中的技能加入项目。', object({ id: string, role: string }, ['id']), args => {
    if (!catalog.skills.some(s => s.id === args.id)) throw Error('请先用 skills_search 查找有效的技能 ID。');
    return queue('add_skill', { fields: JSON.stringify(args) });
  });
  const { n: number, executor, ...shot } = PLAN_SCHEMA.properties.shots.items.properties;
  add('lab_update_shot', '修改已有分镜的指定字段。变更生成方式请用 lab_submit_plan。',
    object({ n, fields: { ...object(shot, []), minProperties: 1 } }), args => {
      if (!previewShot(structuredClone(project), args.n, args.fields)) throw Error('镜头不存在。');
      return queue('set_shot', { n: args.n, fields: JSON.stringify(args.fields) });
    });
  add('lab_remove_shot', '删除指定分镜，后续镜号前移。', object({ n }), args => {
    if (!project.plan?.shots.some(sh => sh.n === args.n)) throw Error('镜头不存在。');
    return queue('remove_shot', args);
  });
  add('ledger', '记录一条需求变化。', fields.ledger.items, args => { turn.ledger.push(args); });
  add('ask', '显示问题和选项。', fields.ask.anyOf[1], args => { turn.ask = args; });
  add('proposals', '添加一个生成确认按钮，不执行生成。', fields.proposals.items, args => {
    if (planning && !project.plan) throw Error('请先用 lab_submit_plan 提交完整规划，再提议生成。');
    turn.proposals.push(args);
  });
  if (canSearch) add('search', '仅发起搜索，宿主取回结果后继续本轮。', object({ queries: { ...fields.search, minItems: 1, maxItems: 3 } }),
    ({ queries }) => { turn.search = queries; });
  if (stage) {
    const run = createStageTurn(stage);
    let approved, sequence = 0;
    add('stage', '操作本项目 3D 导演台，按 discover、describe、call 获取工具和结果。', STAGE_AGENT_SCHEMA.properties.stage.anyOf[1], async req => {
      turn.usedStage = true;
      const index = ++sequence;
      onStage?.(index, req.name, 'running', req.action);
      try {
        const { images, ...receipt } = await run(req, signal);
        if (images?.length && approved === undefined) approved = Boolean(await confirmStageImages?.());
        signal?.throwIfAborted();
        if (images?.length && !approved) receipt.imagesWithheld = true;
        onStage?.(index, req.name, receipt.isError ? 'failed' : 'done', req.action);
        const content = [{ type: 'text', text: JSON.stringify(receipt) }];
        if (approved) for (const { source } of images || []) content.push({ type: 'image', mimeType: source.media_type, data: source.data });
        return { content };
      } catch (err) {
        onStage?.(index, req.name, 'failed', req.action);
        throw err;
      }
    });
  }
  if (planning?.required) {
    // Station buttons authorize edits to the selected station only.
    const allowed = new Set(['lab_open', 'skills_search', 'skill_read', 'lab_plan_context', 'lab_submit_plan']);
    for (let i = tools.length - 1; i >= 0; i--) if (!allowed.has(tools[i].name)) tools.splice(i, 1);
  }
  const ajv = new Ajv({ allErrors: true });
  let count = 0;
  for (const tool of tools) {
    const run = tool.run;
    tool.inputSchema = { ...tool.inputSchema, additionalProperties: false };
    const validate = ajv.compile(tool.inputSchema);
    tool.run = async args => {
      signal?.throwIfAborted();
      if (++count > 32) throw Error('已达到本轮工具调用上限。');
      if (tool.name === 'lab_submit_plan') turn.planRejected = true;
      if (!validate(args)) {
        const errors = validate.errors.slice(0, 12).map(e => {
          const field = e.params.additionalProperty;
          return field === undefined ? ajv.errorsText([e]) : `data${e.instancePath} must NOT have additional properties: remove ${JSON.stringify(field).slice(0, 100)}`;
        });
        throw Error(errors.join('\n'));
      }
      if (turn.search.length || (tool.name === 'search' && (turn.planned || turn.usedStage || turn.edits.length || turn.ledger.length || turn.proposals.length || turn.ask)))
        throw Error('联网检索需要单独执行，请结束当前轮次。');
      const result = await run(args);
      onTool?.(tool.name);
      return result ?? '已记录。';
    };
  }
  return { turn, tools };
}
