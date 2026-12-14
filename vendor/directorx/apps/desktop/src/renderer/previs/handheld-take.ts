import {
  createCamera,
  newPrevisId,
  sampleCameraFocus,
  sampleCameraRoll,
  type CameraKeyframe,
  type CameraFocus,
  type PrevisOperation,
  type StageCamera,
  type Vec3,
  type ViewPose,
} from "@dx/previs";

export type HandheldSample = Pick<ViewPose, "position" | "target" | "fov" | "rollDeg"> & {
  timeUs: number;
  focus?: CameraFocus;
};
export interface HandheldTake {
  sceneId: string;
  startUs: number;
  samples: HandheldSample[];
  near: number;
  far: number;
}
export interface TakeTreatment {
  inUs: number;
  outUs: number;
  stabilization: number;
  shake: number;
  subjectId: string;
  shakeSeed?: number;
  shakeSpeed?: number;
  focus?: CameraFocus;
  fov?: number;
}
const mixed = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Preserve endpoints and bound memory on long takes. Sample times are always source times. */
export class HandheldRecorder {
  private strideUs = 0;
  private last?: HandheldSample;
  readonly take: HandheldTake;
  constructor(sceneId: string, startUs: number) {
    this.take = { sceneId, startUs, samples: [], near: 0.05, far: 1000 };
  }
  sample(timeUs: number, view: ViewPose, focus?: CameraFocus) {
    const { samples, startUs } = this.take;
    if (timeUs < startUs || (this.last && timeUs < this.last.timeUs)) return;
    this.last = {
      timeUs,
      position: [...view.position],
      target: [...view.target],
      fov: view.fov,
      ...(view.rollDeg && { rollDeg: view.rollDeg }),
      ...(focus && { focus: { ...focus } }),
    };
    if (!samples.length) {
      this.take.near = view.near;
      this.take.far = view.far ?? 1000;
      samples.push({ ...this.last, timeUs: startUs });
    }
    this.take.far = Math.max(this.take.far, view.far ?? 1000);
    const tail = samples[samples.length - 1]!;
    if (timeUs === tail.timeUs) samples[samples.length - 1] = this.last;
    else if (timeUs - tail.timeUs >= this.strideUs) samples.push(this.last);
    if (samples.length > 4096) {
      this.take.samples = samples.filter((_, i) => i % 2 === 0);
      this.strideUs = (timeUs - startUs) / (this.take.samples.length - 1);
    }
  }
  finish(endUs?: number): HandheldTake | undefined {
    if (this.last && endUs !== undefined && endUs > this.last.timeUs)
      this.last = { ...this.last, timeUs: endUs };
    if (this.last && this.take.samples.at(-1)!.timeUs < this.last.timeUs)
      this.take.samples.push(this.last);
    return this.take.samples.length >= 2 ? this.take : undefined;
  }
}
function samplePose(samples: HandheldSample[], timeUs: number): HandheldSample {
  let left = 0,
    right = samples.length - 1;
  while (left + 1 < right) {
    const mid = (left + right) >>> 1;
    if (samples[mid]!.timeUs <= timeUs) left = mid;
    else right = mid;
  }
  const a = samples[left]!,
    b = samples[right]!;
  const t = Math.max(
    0,
    Math.min(1, (timeUs - a.timeUs) / (b.timeUs - a.timeUs)),
  );
  return {
    timeUs,
    position: mixed(a.position, b.position, t),
    target: mixed(a.target, b.target, t),
    fov: a.fov + (b.fov - a.fov) * t,
    rollDeg: sampleCameraRoll(a.rollDeg, b.rollDeg, t),
    focus: sampleCameraFocus(a.focus, b.focus, t),
  };
}

export function handheldCamera(
  take: HandheldTake,
  treatment: TakeTreatment,
  fps: number,
  name: string,
  id: string,
): StageCamera {
  const { inUs, outUs, stabilization, shake, subjectId } = treatment;
  if (
    take.samples.length < 2 ||
    inUs < take.startUs ||
    outUs > take.samples.at(-1)!.timeUs ||
    outUs <= inUs
  )
    throw new Error("无效的手持修剪区间 / Invalid take trim");
  const count = Math.min(
    2047,
    Math.max(1, Math.ceil(((outUs - inUs) * fps) / 1e6)),
  );
  const keyframes: CameraKeyframe[] = [];
  for (let i = 0; i <= count; i++) {
    const timeUs = inUs + Math.round(((outUs - inUs) * i) / count);
    const pose = samplePose(take.samples, timeUs);
    const radius = Math.min(
      stabilization * 220_000,
      timeUs - inUs,
      outUs - timeUs,
    );
    if (radius > 0) {
      // Symmetric kernel in source time; trimming preserves the exact camera pose at each cut.
      const before = samplePose(take.samples, timeUs - radius),
        after = samplePose(take.samples, timeUs + radius);
      pose.position = mixed(
        pose.position,
        mixed(before.position, after.position, 0.5),
        0.65 * stabilization,
      );
      pose.target = mixed(
        pose.target,
        mixed(before.target, after.target, 0.5),
        0.65 * stabilization,
      );
      pose.fov +=
        ((before.fov + after.fov) * 0.5 - pose.fov) * 0.65 * stabilization;
    }
    if (shake > 0) {
      const t =
        ((timeUs - take.startUs) / 1e6) * (treatment.shakeSpeed ?? 1) +
        (treatment.shakeSeed ?? 0) * 0.735;
      const lensDistance = Math.hypot(
        ...pose.target.map((coord, axis) => coord - pose.position[axis]!),
      );
      const offset = Math.min(12, Math.max(0.1, lensDistance)) * shake;
      pose.target[0] +=
        offset * (0.008 * Math.sin(9.1 * t) + 0.003 * Math.sin(23 * t));
      pose.target[1] +=
        offset * (0.005 * Math.sin(13.7 * t) + 0.003 * Math.sin(6.1 * t));
      pose.position[0] += shake * 0.017 * Math.sin(7.9 * t);
      pose.position[1] += shake * 0.011 * Math.sin(11.1 * t);
    }
    const { focus, rollDeg, ...movement } = pose;
    keyframes.push({ ...movement, ...(rollDeg && { rollDeg }), fov: treatment.fov ?? pose.fov, ease: "linear", ...(focus && !treatment.focus && { focus }) });
  }
  const camera = createCamera(name, id),
    first = keyframes[0]!;
  if (!treatment.focus && keyframes.some(key => key.focus) && keyframes.some(key => !key.focus)) {
    for (const key of keyframes) key.focus ??= { mode: "off", fStop: 2.8, distanceM: 5 };
  }
  const focus = treatment.focus ?? first.focus;
  // Constant focus remains a normal camera property, editable with the existing inspector.
  if (keyframes.every(key => key.focus?.mode === first.focus?.mode && key.focus?.subjectId === first.focus?.subjectId &&
    key.focus?.distanceM === first.focus?.distanceM && key.focus?.fStop === first.focus?.fStop))
    for (const key of keyframes) delete key.focus;
  return {
    ...camera,
    near: take.near,
    far: take.far,
    position: first.position,
    target: first.target,
    fov: first.fov!,
    ...(subjectId ? { followObjectId: subjectId } : {}),
    ...(focus && focus.mode !== "off"
      ? { focus }
      : {}),
    motion: { type: "keyframes", startUs: inUs, endUs: outUs, keyframes },
  };
}

export const RECENT_MIN_US = 3_000_000;
const RECENT_MAX_US = 60_000_000;
const SCENE_LIMIT_US = 86_400_000_000;

/** Previewing with the scene clock parked still generates a continuous camera path.
 * Keep one minute at up to 60 Hz; a seek starts a fresh window at the new insertion point. */
export class RecentHandheldFrames {
  private samples: Array<HandheldSample & { far: number }> = [];
  private sceneId = "";
  private insertionUs = 0;
  private near = .05;

  push(sceneId: string, sceneTimeUs: number, wallUs: number, view: ViewPose, focus?: CameraFocus) {
    if (this.sceneId !== sceneId || this.insertionUs !== sceneTimeUs) {
      this.samples = [];
      this.sceneId = sceneId;
      this.insertionUs = sceneTimeUs;
    }
    const timeUs = Math.round(wallUs);
    if (this.samples.length && timeUs - this.samples.at(-1)!.timeUs < 1e6 / 60) return;
    this.near = view.near;
    this.samples.push({ timeUs, far: view.far ?? 1000, position: [...view.position], target: [...view.target], fov: view.fov,
      ...(view.rollDeg && { rollDeg: view.rollDeg }),
      ...(focus && { focus: { ...focus } }) });
    const cutoff = timeUs - RECENT_MAX_US;
    while (this.samples.length > 1 && this.samples[1]!.timeUs <= cutoff) this.samples.shift();
  }

  get durationUs() {
    if (this.samples.length < 2) return 0;
    return Math.max(0, Math.min(RECENT_MAX_US, SCENE_LIMIT_US - this.insertionUs, this.samples.at(-1)!.timeUs - this.samples[0]!.timeUs));
  }

  take(): HandheldTake | undefined {
    const duration = this.durationUs;
    if (duration < RECENT_MIN_US) return;
    const firstTime = this.samples.at(-1)!.timeUs - duration;
    const far = this.samples.reduce((distance, sample) => Math.max(distance, sample.far), 1);
    const rest = this.samples.filter(sample => sample.timeUs > firstTime).map(({far: _, ...pose}) => pose);
    const trimmed = [samplePose(this.samples, firstTime), ...rest];
    return { sceneId: this.sceneId, startUs: this.insertionUs, near: this.near, far,
      samples: trimmed.map(sample => ({ ...sample, timeUs: this.insertionUs + sample.timeUs - firstTime })) };
  }
}

/** Copies leave the source cameras/shots available for comparison and normal history. */
export function handheldOperations(
  camera: StageCamera,
  shotName: string,
): PrevisOperation[] {
  const copy = { ...camera, id: newPrevisId() };
  return [
    { op: "camera.add", camera: copy },
    {
      op: "shot.add",
      shot: {
        id: newPrevisId(),
        name: shotName,
        cameraId: copy.id,
        inUs: copy.motion.startUs,
        outUs: copy.motion.endUs,
        speed: 1,
      },
    },
  ];
}
