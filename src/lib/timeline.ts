import type {
  Actor,
  BackgroundValue,
  Expression,
  Keyframe,
  MouthShape,
  Pose,
  Project,
  TrackId,
  Tracks,
} from '../types';
import { clamp, mix } from './color';
import { DEFAULT_EXPRESSION, DEFAULT_MOUTH, defaultPose, villageBackground } from './actorData';

export function uid(prefix = 'k') {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

export function snapTime(time: number, fps: number) {
  return Math.round(clamp(time, 0, 3600) * fps) / fps;
}

export function formatTimecode(time: number, fps: number) {
  const totalFrames = Math.max(0, Math.round(time * fps));
  const f = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const s = totalSeconds % 60;
  const m = Math.floor(totalSeconds / 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
}

export function formatSeconds(time: number) {
  const s = Math.max(0, Math.floor(time));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function sorted<T>(keys: Keyframe<T>[]) {
  return [...keys].sort((a, b) => a.time - b.time);
}

export function evalNumber(keys: Keyframe<number>[], time: number, fallback: number) {
  if (!keys.length) return fallback;
  const ks = sorted(keys);
  if (time <= ks[0].time) return ks[0].value;
  if (time >= ks[ks.length - 1].time) return ks[ks.length - 1].value;
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i];
    const b = ks[i + 1];
    if (time >= a.time && time <= b.time) {
      const span = b.time - a.time;
      const t = span <= 0 ? 1 : (time - a.time) / span;
      return a.value + (b.value - a.value) * t;
    }
  }
  return ks[ks.length - 1].value;
}

export function evalStep<T>(keys: Keyframe<T>[], time: number, fallback: T): T {
  if (!keys.length) return fallback;
  const ks = sorted(keys);
  if (time < ks[0].time) return ks[0].value;
  let value = ks[0].value;
  for (const key of ks) {
    if (key.time <= time + 1e-6) value = key.value;
    else break;
  }
  return value;
}

export function evalPose(keys: Keyframe<Pose>[], time: number, fallback: Pose): Pose {
  if (!keys.length) return fallback;
  const ks = sorted(keys);
  const pick = (a: Pose, b: Pose, t: number): Pose => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    scale: a.scale + (b.scale - a.scale) * t,
    rotation: a.rotation + (b.rotation - a.rotation) * t,
    headTilt: a.headTilt + (b.headTilt - a.headTilt) * t,
  });
  if (time <= ks[0].time) return { ...ks[0].value };
  if (time >= ks[ks.length - 1].time) return { ...ks[ks.length - 1].value };
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i];
    const b = ks[i + 1];
    if (time >= a.time && time <= b.time) {
      const span = b.time - a.time;
      return pick(a.value, b.value, span <= 0 ? 1 : (time - a.time) / span);
    }
  }
  return { ...ks[ks.length - 1].value };
}

export function evalBackground(keys: Keyframe<BackgroundValue>[], time: number, fallback: BackgroundValue): BackgroundValue {
  if (!keys.length) return fallback;
  const ks = sorted(keys);
  const step = evalStep(ks, time, ks[0].value);
  let c1 = step.color1;
  let c2 = step.color2;
  if (time <= ks[0].time) {
    c1 = ks[0].value.color1;
    c2 = ks[0].value.color2;
  } else if (time < ks[ks.length - 1].time) {
    for (let i = 0; i < ks.length - 1; i++) {
      const a = ks[i];
      const b = ks[i + 1];
      if (time >= a.time && time <= b.time) {
        const span = b.time - a.time;
        const t = span <= 0 ? 1 : (time - a.time) / span;
        c1 = mix(a.value.color1, b.value.color1, t);
        c2 = mix(a.value.color2, b.value.color2, t);
        break;
      }
    }
  }
  return { preset: step.preset, color1: c1, color2: c2, ...(step.locationId ? { locationId: step.locationId } : {}) };
}

export interface SceneFrameState {
  background: BackgroundValue;
  actor: Actor;
  pose: Pose;
  jaw: number;
  mouth: MouthShape;
  expression: Expression;
}

export function sceneAt(project: Project, time: number): SceneFrameState {
  const fallbackPose = defaultPose(project.actor);
  const fallbackBg = villageBackground('tin-house');
  return {
    background: evalBackground(project.tracks.background, time, fallbackBg),
    actor: project.actor,
    pose: evalPose(project.tracks.pose, time, fallbackPose),
    jaw: clamp(evalNumber(project.tracks.jaw, time, 0), 0, 1),
    mouth: evalStep(project.tracks.mouth, time, DEFAULT_MOUTH),
    expression: evalStep(project.tracks.expression, time, DEFAULT_EXPRESSION),
  };
}

export function upsertKey<T>(
  keys: Keyframe<T>[],
  time: number,
  value: T,
  id?: string,
): { keys: Keyframe<T>[]; id: string } {
  const existing = keys.find((k) => Math.abs(k.time - time) < 0.0008);
  if (existing) {
    return { keys: sorted(keys.map((k) => (k.id === existing.id ? { ...k, value } : k))), id: existing.id };
  }
  const newId = id ?? uid();
  return { keys: sorted([...keys, { id: newId, time, value }]), id: newId };
}

export function removeKey<T>(keys: Keyframe<T>[], id: string) {
  return keys.filter((k) => k.id !== id);
}

export function moveKey<T>(keys: Keyframe<T>[], id: string, time: number): Keyframe<T>[] {
  const moving = keys.find((k) => k.id === id);
  if (!moving) return keys;
  const others = keys.filter((k) => k.id !== id && Math.abs(k.time - time) >= 0.0008);
  return sorted([...others, { ...moving, time }]);
}

export function setTrackValue<T>(project: Project, track: TrackId, keys: Keyframe<T>[]): Project {
  return {
    ...project,
    tracks: { ...project.tracks, [track]: keys } as Tracks,
    updatedAt: Date.now(),
  };
}

export function addKeyAt<T>(project: Project, track: TrackId, time: number, value: T, id?: string): { project: Project; id: string } {
  const current = project.tracks[track] as Keyframe<T>[];
  const res = upsertKey(current, snapTime(time, project.fps), value, id);
  return { project: setTrackValue(project, track, res.keys), id: res.id };
}

export function changeDuration(project: Project, duration: number): Project {
  const d = clamp(duration, 1, 120);
  const clampKeys = <T,>(keys: Keyframe<T>[]): Keyframe<T>[] => {
    const out: Keyframe<T>[] = [];
    for (const k of keys) {
      const time = Math.min(k.time, d);
      const existing = out.find((x) => Math.abs(x.time - time) < 0.0008);
      if (existing) existing.value = k.value;
      else out.push({ ...k, time });
    }
    return out.sort((a, b) => a.time - b.time);
  };
  return {
    ...project,
    duration: d,
    tracks: {
      pose: clampKeys(project.tracks.pose),
      jaw: clampKeys(project.tracks.jaw),
      mouth: clampKeys(project.tracks.mouth),
      expression: clampKeys(project.tracks.expression),
      background: clampKeys(project.tracks.background),
    },
    updatedAt: Date.now(),
  };
}

export function changeFps(project: Project, fps: number): Project {
  const f = clamp(Math.round(fps), 6, 60);
  const snapKeys = <T,>(keys: Keyframe<T>[]): Keyframe<T>[] => {
    const out: Keyframe<T>[] = [];
    for (const k of sorted(keys)) {
      const time = snapTime(Math.min(k.time, project.duration), f);
      const existing = out.find((x) => Math.abs(x.time - time) < 0.0008);
      if (existing) existing.value = k.value;
      else out.push({ ...k, time });
    }
    return out;
  };
  return {
    ...project,
    fps: f,
    tracks: {
      pose: snapKeys(project.tracks.pose),
      jaw: snapKeys(project.tracks.jaw),
      mouth: snapKeys(project.tracks.mouth),
      expression: snapKeys(project.tracks.expression),
      background: snapKeys(project.tracks.background),
    },
    updatedAt: Date.now(),
  };
}

export const TRACK_META: { id: TrackId; label: string; hint: string; color: string }[] = [
  { id: 'pose', label: 'Body & head', hint: 'Position, scale and tilt', color: '#FF7A66' },
  { id: 'expression', label: 'Expressions', hint: 'Mood and eyes', color: '#A78BFA' },
  { id: 'jaw', label: 'Face / jaw', hint: 'Jaw opening 0–100%', color: '#5EE6B8' },
  { id: 'mouth', label: 'Mouth shapes', hint: 'Closed, A, E, I, O, U, M', color: '#FFD166' },
  { id: 'background', label: 'Background', hint: 'Scene preset and colors', color: '#6BB7FF' },
];
