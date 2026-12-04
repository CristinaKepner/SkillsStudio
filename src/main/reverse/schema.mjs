// JSON schemas for the template card (reverse engineering output) and the distilled skill.
// Strict structured-output rules: every object lists all properties as required and sets
// additionalProperties: false.

const str = (description) => ({ type: 'string', description });
const strArr = (description) => ({ type: 'array', items: { type: 'string' }, description });
const obj = (properties, description) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
  ...(description ? { description } : {}),
});

export const CARD_SCHEMA = obj({
  title: str('Short name for this technique or video, in the output language.'),
  one_line: str('One sentence: what the video is and what makes it work.'),
  format: obj({
    aspect: str('e.g. 9:16'),
    duration_s: { type: 'number' },
    shot_count: { type: 'integer' },
    pace: str('Editing rhythm in words, with cuts per minute.'),
  }),
  hook: str('What happens in the first 1–3 seconds to hold attention.'),
  structure: strArr('Beats in order, e.g. "hook → reveal → escalation → payoff".'),
  shots: {
    type: 'array',
    description: 'One entry per detected shot (merge only obvious duplicates).',
    items: obj({
      idx: { type: 'integer' },
      start_s: { type: 'number' },
      end_s: { type: 'number' },
      shot_size: str('ECU/CU/MCU/MS/WS/EWS'),
      angle: str('eye level, low, high, overhead, dutch…'),
      camera_move: str('static, push in, pull out, pan, tilt, orbit, crane, handheld, FPV, speed ramp…'),
      subject_action: str('What is seen and what changes in the shot.'),
      lighting: str('Key light, colour, contrast.'),
      transition_in: str('cut, match cut, whip, morph, fade, J-cut… for shot 1 use "open".'),
      purpose: str('What the shot does for the piece.'),
      reconstruction_prompt: str('A generation prompt (image or video) that would rebuild this shot, generic enough to reuse; describe observable things.'),
    }),
  },
  style: obj({
    palette: str(''),
    lighting: str(''),
    lens_and_texture: str(''),
    graphics_and_text: str('Captions, titles, overlays; "none" if none.'),
  }),
  sound_guess: str('Music, voice, sound design, inferred from the post and the loudness data; say when it is a guess.'),
  techniques: {
    type: 'array',
    description: 'The reusable techniques, most important first.',
    items: obj({
      name: str(''),
      how: str('How to do it, concretely, step by step if needed.'),
      evidence_shots: { type: 'array', items: { type: 'integer' } },
      transferable: { type: 'boolean', description: 'True if it carries over to other subjects and briefs.' },
    }),
  },
  tool_guess: obj({
    models: strArr('Likely generation models or apps, from the post text and the look.'),
    pipeline: str('Likely workflow: keyframes first? image-to-video? reference video? edit in CapCut?'),
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
  }),
  reproduction_plan: strArr('Ordered steps to make a new video with the same technique on a different subject.'),
  skill_draft: obj({
    name: str('kebab-case skill name, ascii, ≤ 40 chars, describing the technique not the source video.'),
    description: str('Third-person trigger description for an agent: what the skill does and when to use it (user phrases that should trigger it). ≤ 600 chars.'),
    when_to_use: strArr(''),
    inputs: strArr('What the user must provide.'),
    workflow: strArr('Numbered steps the agent follows.'),
    prompt_templates: {
      type: 'array',
      items: obj({ name: str(''), template: str('Use {placeholders} for the parts that change.') }),
    },
    qa_checklist: strArr('Checks that tell whether the output matches the technique.'),
    pitfalls: strArr(''),
  }),
  uncertainties: strArr('What you could not tell from frames and text, e.g. audio, exact model, hidden steps.'),
});

export const SKILL_SCHEMA = obj({
  name: str('kebab-case, ascii, ≤ 40 chars.'),
  description: str('Third-person trigger description, ≤ 900 chars: what it does and when to use it.'),
  skill_md_body: str('The SKILL.md body in Markdown, without frontmatter. Sections: overview, when to use, inputs, workflow, prompt templates, QA checklist, pitfalls, examples (described, not copied from the sources).'),
  files: {
    type: 'array',
    description: 'Extra files for the skill folder, e.g. templates/prompts.json, references/technique.md. Paths are relative, ascii, no "..".',
    items: obj({ path: str(''), content: str('') }),
  },
  changelog: str('One paragraph: what this version learned from the approved cards and the user feedback.'),
});

export const JSON_HINT = 'Reply with one JSON object only, no prose and no code fence, matching the schema given in the instructions.';
