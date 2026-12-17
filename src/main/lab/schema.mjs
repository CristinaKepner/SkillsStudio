import { OVERLAY_SCHEMA } from './overlay.mjs';

// JSON shapes of the Lab: the production plan (director → shots → camera → lighting → sound) and
// the agent's reply. Strict-output friendly: every object lists all keys as required.
const str = (description) => ({ type: 'string', description });
const num = (description) => ({ type: 'number', description });
const arr = (items, description) => ({ type: 'array', items, ...(description ? { description } : {}) });
const obj = (properties, description) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties, ...(description ? { description } : {}) });

export const STAGES = ['director', 'cast', 'shots', 'camera', 'lighting', 'sound', 'generate', 'edit'];
export const PLAN_STAGES = ['director', 'cast', 'shots', 'camera', 'lighting', 'sound'];

const SHOT = obj({
  executor: { type: 'string', enum: ['video', 'remotion'], description: 'For generated pictures: video model or silent programmatic animation. Ignored for existing footage.' },
  overlay: OVERLAY_SCHEMA,
  n: { type: 'integer' },
  act: str('Which act of the director plan this shot belongs to.'),
  seconds: num('Planned length on the timeline, 2–15.'),
  what: str('What is seen: subject, action, setting — observable, concrete, one main action.'),
  shot_size: str('ECU/CU/MCU/MS/WS/EWS'),
  camera: str('One main camera move with start/end framing and speed, e.g. "slow push-in from MS to CU". Static is allowed.'),
  lighting: str('Key light direction, quality, colour temperature, practicals, mood; keep continuity with neighbours.'),
  dialogue: str('Exact spoken line(s) with speaker, in the video language, or "" for none. Short: it must fit the shot.'),
  sfx: str('Diegetic sounds and ambience in this shot, or "".'),
  music_cue: str('What the BGM does here: in, out, swell, drop, hit on cut, or "continue".'),
  transition: { type: 'string', enum: ['cut', 'dissolve', 'fade', 'match-cut', 'whip'], description: 'Transition INTO this shot (shot 1: "fade" or "cut").' },
  characters: arr({ type: 'string' }, 'ids of characters that appear'),
  setting: str('id of the setting'),
  skills: arr({ type: 'string' }, 'ids of recipe items or library skills this shot applies'),
  source: obj({
    footage: str('id of the user\'s own footage this shot is cut from, or "" for a generated shot'),
    start: num('Seconds into that footage where the shot starts (0 when generated)'),
    end: num('Seconds into that footage where it ends (0 when generated)'),
  }, 'Where the picture comes from: a stretch of the user\'s footage, or generated'),
  story: str('What changes in the story in this shot, and how it follows from the previous shot (cause → effect). One sentence.'),
  state: arr(obj({
    id: str('character id'),
    wardrobe: str('What this character wears in this shot; identical to the previous appearance unless the story changes it'),
    emotion: str('Emotion / expression in this shot'),
    holding: str('What they hold or carry at the start of this shot, or ""'),
    action: str('Where they are and what they are doing at the start of this shot'),
  }), 'One entry per character in the shot: their continuity state at the start of the shot.'),
});

export const PLAN_SCHEMA = obj({
  director: obj({
    forbidVideoModel: { type: 'boolean', description: 'True if the user forbids video models, including for generated music.' },
    title: str('Working title.'),
    logline: str('One sentence.'),
    mood_curve: str('How the feeling moves, e.g. "quiet → anticipation → warmth".'),
    acts: arr(obj({ name: str(''), seconds: num(''), purpose: str('') })),
    base_style: str('Look of the underlying camera image only: medium, lens, grain, palette, era. No motion graphics, overlay layout or caption direction.'),
    motion_style: str('Visual direction for Remotion only: graphics, diagrams, typography, labels and animation. Empty when unused.'),
    premise: str('The story in one or two sentences: who wants what, what stands in the way, how it ends.'),
    characters: arr(obj({
      id: str('short ascii id'),
      name: str(''),
      role: str('Their part in the story'),
      identity: str('What never changes: apparent age, build, face shape, skin, hair colour and cut, eye colour, glasses, marks. Concrete enough to redraw the same person.'),
      wardrobe: str('Default outfit with colours and materials, and signature props'),
      voice: str('Voice for dialogue: gender, age, timbre, pace'),
      look: str('identity + wardrobe in one line (used in prompts)'),
    })),
    settings: arr(obj({ id: str('short ascii id'), name: str(''), look: str('Place, time of day, materials, colours.') })),
    music: obj({ brief: str('Director-authored instrumental score brief: palette, motif, style and how it supports dialogue.'), bpm: { type: 'integer' }, arc: str('How music develops across acts, including pauses and featured passages.') }),
    setups: arr(obj({ what: str('An object, line or fact the story sets up'), setup_shot: { type: 'integer' }, payoff_shot: { type: 'integer' } }), 'Setups and their payoffs, so nothing introduced is dropped'),
    notes: str('What each recipe item contributes and any assumption you made.'),
  }),
  shots: arr(SHOT),
});

export const AGENT_SCHEMA = obj({
  reply: str('What you tell the user now, in their language, short and concrete.'),
  ask: {
    anyOf: [
      { type: 'null' },
      obj({ question: str(''), options: arr(obj({ label: str('2–10 words'), why: str('consequence: what changes, what it costs') })) }),
    ],
  },
  ledger: arr(obj({ op: { type: 'string', enum: ['add', 'update', 'drop'] }, id: str('existing id for update/drop, "" for add'), text: str(''), state: { type: 'string', enum: ['生效', '待定', '已作废'] } })),
  edits: arr(obj({
    type: { type: 'string', enum: ['replan', 'set_shot', 'set_brief', 'add_skill', 'remove_shot'] },
    stage: str('for replan: director|cast|shots|camera|lighting|sound; else ""'),
    instruction: str('for replan: what to change; else ""'),
    n: { type: 'integer', description: 'shot number for set_shot/remove_shot, else 0' },
    fields: str('for set_shot: JSON object text with any of what, shot_size, camera, lighting, dialogue, sfx, music_cue, seconds, transition, overlay (null removes it; otherwise an object with brief, text, placement, start, end, style, animation; times in shot seconds, 0 <= start < end <= shot.seconds); for set_brief: JSON with brief/duration/ratio; for add_skill: JSON {"id":"<catalog id>","role":"…"}; else ""'),
  })),
  search: arr({ type: 'string' }, '0–3 web search queries when the answer needs facts, real references, trends or anything current you are not sure of; empty otherwise'),
  proposals: arr(obj({ what: { type: 'string', enum: ['characters', 'keyframes', 'clips', 'bgm', 'edit', 'all'] }, shots: arr({ type: 'integer' }), label: str('button text, e.g. "先出 12 张关键帧"') })),
});

// Attach the stage loop only when the host provides its project-scoped service.
export const STAGE_AGENT_SCHEMA = obj({
  ...AGENT_SCHEMA.properties,
  stage: { anyOf: [{ type: 'null' }, obj({
    action: { type: 'string', enum: ['discover', 'describe', 'call', 'page'] },
    name: str('discover: keywords (empty = all); describe/call: exact tool name; page: JSON pointer or empty'),
    args: str('call: JSON object string. Otherwise empty.'),
    offset: { type: 'integer', minimum: 0, description: 'page: next character offset. Otherwise 0.' },
  })] },
});
