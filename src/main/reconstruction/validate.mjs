import { vec, coincident, parallel, forward } from './geometry.mjs';

export function validateProgram(program) {
  const issues = [], ids = new Set();
  const check = (ok, path, reason) => { if (!ok) issues.push({ path, reason }); };
  const positive = n => Number.isFinite(n) && n > 0;
  function identify(item, path) {
    check(typeof item?.id === 'string' && item.id.length && !ids.has(item.id), path, 'missing or duplicate id');
    ids.add(item?.id);
    check(typeof item?.name === 'string', path, 'missing name');
  }
  function keys(list, path, start, end, camera) {
    if (!Array.isArray(list) || !list.length) return check(false, path, 'expected nonempty track');
    let prior = -Infinity;
    for (const [i, k] of list.entries()) {
      const p = path + '[' + i + ']';
      check(Number.isFinite(start) && Number.isFinite(end) && Number.isFinite(k?.t) &&
        k.t >= start && k.t <= end && k.t > prior, p, 'invalid key time');
      prior = Number.isFinite(k?.t) ? k.t : -Infinity;
      check(vec(k?.position), p, 'invalid position');
      if (camera) {
        check(positive(k?.fov) && k.fov < 180, p, 'invalid vertical fov');
        if (k?.gateOffset !== undefined) check(vec(k.gateOffset, 2), p, 'invalid lens shift');
        if (k?.orthoHeight !== undefined) check(positive(k.orthoHeight), p, 'invalid orthographic height');
        check((k?.orthoHeight === undefined) === (list[0]?.orthoHeight === undefined), p, 'projection type changes within a shot');
        if (!vec(k?.target) || !vec(k?.position) || coincident(k.target, k.position)) check(false, p, 'invalid view direction');
        else check(vec(k.up ?? [0, 1, 0]) && !parallel(forward(k), k.up ?? [0, 1, 0]), p, 'degenerate camera up');
      } else attributes(k, p);
    }
  }
  function attributes(object, path) {
    if (object?.size !== undefined) check(vec(object.size) && object.size.every(positive), path, 'invalid size');
    if (object?.rotation !== undefined) check(vec(object.rotation, 4) && Math.abs(Math.hypot(...object.rotation) - 1) < 1e-5, path, 'invalid quaternion');
    if (object?.visible !== undefined) check(typeof object.visible === 'boolean', path, 'invalid visibility');
  }
  check(program?.version === 1 && typeof program.title === 'string', 'program', 'expected v1 program and title');
  for (const field of ['width', 'height', 'duration', 'fps']) check(positive(program?.[field]), field, 'expected positive number');
  let t = 0;
  const scenes = program?.scenes;
  if (!Array.isArray(scenes) || !scenes.length) return { ok: false, issues: [...issues, { path: 'scenes', reason: 'expected scenes' }] };
  for (const [i, scene] of scenes.entries()) {
    const path = 'scenes[' + i + ']';
    identify(scene, path);
    const start = t;
    if (!Array.isArray(scene?.shots) || !scene.shots.length) check(false, path, 'missing shots');
    else for (const [j, shot] of scene.shots.entries()) {
      const p = path + '.shots[' + j + ']';
      identify(shot, p);
      check(Number.isFinite(t) && shot?.start === t && Number.isFinite(shot?.end) && shot.end > t, p, 'expected continuous positive shot interval');
      keys(shot?.camera, p + '.camera', shot?.start, shot?.end, true);
      t = shot?.end;
    }
    if (!Array.isArray(scene?.objects)) check(false, path, 'missing objects');
    else for (const [j, object] of scene.objects.entries()) {
      const p = path + '.objects[' + j + ']';
      identify(object, p);
      check(['person', 'box', 'sphere', 'cylinder', 'plane'].includes(object?.kind), p, 'unsupported kind');
      check(vec(object?.position) && vec(object?.size), p, 'expected centre and dimensions');
      if (object?.color !== undefined) check(typeof object.color === 'string' && /^#[a-f0-9]{6}$/i.test(object.color), p, 'invalid color');
      attributes(object, p);
      if (object?.keys !== undefined) keys(object.keys, p + '.keys', start, t, false);
    }
  }
  check(t === program?.duration, 'duration', 'shot coverage differs from duration');
  return { ok: !issues.length, issues };
}
