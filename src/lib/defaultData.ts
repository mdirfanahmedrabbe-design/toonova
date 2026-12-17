import type {
  Actor,
  BackgroundValue,
  Expression,
  Keyframe,
  MouthShape,
  Pose,
  Profile,
  Project,
  Tracks,
} from '../types';
import { BUILTIN_ACTORS, defaultPose, villageBackground } from './actorData';
import { uid } from './timeline';

const KEY = {
  projects: 'toonova.projects.v1',
  currentProject: 'toonova.currentProject.v1',
  actors: 'toonova.actors.v1',
  profile: 'toonova.profile.v1',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function loadProfile(): Profile {
  const p = safeRead<Profile>(KEY.profile, { name: 'Guest creator', plan: 'free' });
  return { name: p?.name || 'Guest creator', plan: p?.plan === 'pro' ? 'pro' : 'free' };
}

export function saveProfile(profile: Profile) {
  safeWrite(KEY.profile, profile);
}

export function loadActors(): Actor[] {
  const custom = safeRead<Actor[]>(KEY.actors, []);
  const clean = Array.isArray(custom)
    ? custom.filter((a) => a && a.id && !a.builtin && a.name).map((a) => ({ ...a, builtin: false }))
    : [];
  return [...BUILTIN_ACTORS, ...clean];
}

export function saveCustomActors(actors: Actor[]) {
  safeWrite(KEY.actors, actors.filter((a) => !a.builtin));
}

interface TalkBeat {
  jaw: number;
  shape: MouthShape;
}

function talkPhrase(start: number, beats: TalkBeat[], step: number, fps: number) {
  const jaw: Keyframe<number>[] = [];
  const mouth: Keyframe<MouthShape>[] = [];
  const add = (time: number, value: number, shape: MouthShape) => {
    const t = Math.round(time * fps) / fps;
    if (!jaw.some((k) => Math.abs(k.time - t) < 0.0008)) jaw.push({ id: uid('jaw'), time: t, value });
    const lastShape = mouth.length ? mouth[mouth.length - 1].value : null;
    if (lastShape !== shape || !mouth.some((k) => Math.abs(k.time - t) < 0.0008)) {
      const ex = mouth.find((k) => Math.abs(k.time - t) < 0.0008);
      if (!ex) mouth.push({ id: uid('mo'), time: t, value: shape });
    }
  };
  add(start, 0.02, 'closed');
  beats.forEach((beat, i) => {
    const t = start + (i + 1) * step;
    add(t, beat.jaw, beat.shape);
  });
  add(start + (beats.length + 1) * step, 0.01, 'closed');
  return { jaw, mouth };
}

export function createDemoProject(actor: Actor = BUILTIN_ACTORS[0]): Project {
  const fps = 24;
  const duration = 8;
  const poseBase = defaultPose(actor);
  const y = poseBase.y;
  const s = poseBase.scale;
  const poseKeys: Keyframe<Pose>[] = [
    { id: uid('pose'), time: 0, value: { ...poseBase, x: 640, y, scale: s, rotation: 0, headTilt: 0 } },
    { id: uid('pose'), time: 1.2, value: { ...poseBase, x: 622, y: y - 4, scale: s + 0.015, rotation: -1.6, headTilt: -4 } },
    { id: uid('pose'), time: 2.5, value: { ...poseBase, x: 640, y: y - 9, scale: s + 0.025, rotation: 0, headTilt: 2 } },
    { id: uid('pose'), time: 3.7, value: { ...poseBase, x: 658, y: y - 3, scale: s + 0.01, rotation: 1.6, headTilt: 4.5 } },
    { id: uid('pose'), time: 4.9, value: { ...poseBase, x: 642, y, scale: s, rotation: 0, headTilt: -1 } },
    { id: uid('pose'), time: 6.2, value: { ...poseBase, x: 626, y: y - 4, scale: s + 0.012, rotation: -1.2, headTilt: -3.5 } },
    { id: uid('pose'), time: 7.4, value: { ...poseBase, x: 640, y, scale: s, rotation: 0, headTilt: 0 } },
    { id: uid('pose'), time: 8, value: { ...poseBase, x: 640, y, scale: s, rotation: 0, headTilt: 0 } },
  ];

  const exprKeys: { time: number; value: Expression }[] = [
    { time: 0, value: 'neutral' },
    { time: 0.65, value: 'happy' },
    { time: 2.8, value: 'surprised' },
    { time: 3.5, value: 'happy' },
    { time: 4.15, value: 'neutral' },
    { time: 5.0, value: 'sad' },
    { time: 5.85, value: 'happy' },
    { time: 6.3, value: 'neutral' },
    { time: 7.55, value: 'happy' },
  ];
  const expression = exprKeys.map((k) => ({ id: uid('ex'), time: k.time, value: k.value }));

  const phraseA: TalkBeat[] = [
    { jaw: 0.88, shape: 'A' }, { jaw: 0.34, shape: 'E' }, { jaw: 0.62, shape: 'O' }, { jaw: 0.1, shape: 'M' },
    { jaw: 0.8, shape: 'A' }, { jaw: 0.42, shape: 'I' }, { jaw: 0.7, shape: 'E' }, { jaw: 0.12, shape: 'M' },
    { jaw: 0.58, shape: 'O' }, { jaw: 0.3, shape: 'U' }, { jaw: 0.84, shape: 'A' }, { jaw: 0.36, shape: 'I' },
    { jaw: 0.64, shape: 'E' }, { jaw: 0.1, shape: 'M' }, { jaw: 0.72, shape: 'A' }, { jaw: 0.48, shape: 'O' },
    { jaw: 0.26, shape: 'E' }, { jaw: 0.76, shape: 'A' }, { jaw: 0.3, shape: 'U' }, { jaw: 0.58, shape: 'O' },
    { jaw: 0.16, shape: 'M' }, { jaw: 0.8, shape: 'A' }, { jaw: 0.38, shape: 'E' }, { jaw: 0.52, shape: 'I' },
  ];
  const phraseB: TalkBeat[] = [
    { jaw: 0.72, shape: 'E' }, { jaw: 0.5, shape: 'A' }, { jaw: 0.14, shape: 'M' }, { jaw: 0.66, shape: 'O' },
    { jaw: 0.34, shape: 'I' }, { jaw: 0.78, shape: 'A' }, { jaw: 0.22, shape: 'E' }, { jaw: 0.56, shape: 'U' },
    { jaw: 0.76, shape: 'A' }, { jaw: 0.12, shape: 'closed' },
  ];
  const phraseC: TalkBeat[] = [
    { jaw: 0.6, shape: 'O' }, { jaw: 0.36, shape: 'E' }, { jaw: 0.82, shape: 'A' }, { jaw: 0.14, shape: 'M' },
    { jaw: 0.5, shape: 'U' }, { jaw: 0.7, shape: 'E' }, { jaw: 0.32, shape: 'I' }, { jaw: 0.74, shape: 'A' },
    { jaw: 0.16, shape: 'M' }, { jaw: 0.44, shape: 'O' }, { jaw: 0.08, shape: 'closed' },
  ];
  const a = talkPhrase(0.82, phraseA, 0.098, fps);
  const b = talkPhrase(4.22, phraseB, 0.102, fps);
  const c = talkPhrase(6.25, phraseC, 0.095, fps);
  const jaw = [...a.jaw, ...b.jaw, ...c.jaw].sort((x, y2) => x.time - y2.time);
  const mouth = [...a.mouth, ...b.mouth, ...c.mouth].sort((x, y2) => x.time - y2.time);

  const yard = villageBackground('yard');
  const paddy = villageBackground('paddy-field');
  const background: Keyframe<BackgroundValue>[] = [
    { id: uid('bg'), time: 0, value: yard },
    { id: uid('bg'), time: 3.92, value: yard },
    { id: uid('bg'), time: 4, value: paddy },
    { id: uid('bg'), time: 8, value: paddy },
  ];

  const now = Date.now();
  return {
    id: uid('proj'),
    name: 'Milo says hello',
    fps,
    duration,
    actor: { ...actor },
    tracks: { pose: poseKeys, jaw, mouth, expression, background },
    layers: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function createBlankProject(actor: Actor, index = 1): Project {
  const poseKeys: Keyframe<Pose>[] = [{ id: uid('pose'), time: 0, value: defaultPose(actor) }];
  const tracks: Tracks = {
    pose: poseKeys,
    jaw: [{ id: uid('jaw'), time: 0, value: 0 }],
    mouth: [{ id: uid('mo'), time: 0, value: 'closed' }],
    expression: [{ id: uid('ex'), time: 0, value: 'neutral' }],
    background: [{ id: uid('bg'), time: 0, value: villageBackground('tin-house') }],
  };
  const now = Date.now();
  return {
    id: uid('proj'),
    name: `Untitled scene ${index}`,
    fps: 24,
    duration: 6,
    actor: { ...actor },
    tracks,
    layers: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Upgrade old saved scenes: western default actors and plain backdrops become village ones. */
function migrateProject(p: Project): Project {
  if (!p || !p.tracks) return p;
  const builtin = BUILTIN_ACTORS.find((a) => a.id === p.actor?.id);
  const actor = builtin && !p.actor.villageLook ? { ...builtin } : p.actor;
  const bgKeys = (p.tracks.background || []).map((k) => {
    const v = k.value;
    if (!v) return k;
    if (v.preset === 'studio') return { ...k, value: villageBackground('tin-house') };
    if (v.preset === 'golden') return { ...k, value: villageBackground('yard') };
    if (v.preset === 'village' && !v.locationId) return { ...k, value: villageBackground('tin-house') };
    return k;
  });
  if (bgKeys.length && bgKeys[0].value.preset !== 'village') {
    bgKeys[0] = { ...bgKeys[0], value: villageBackground('tin-house') };
  }
  return { ...p, actor, tracks: { ...p.tracks, background: bgKeys } };
}

export function loadProjects(): Project[] {
  const stored = safeRead<Project[]>(KEY.projects, []);
  if (Array.isArray(stored) && stored.length) {
    const clean = stored.filter((p) => p && p.id && p.tracks && p.actor);
    const migrated = clean.map(migrateProject);
    const changed = migrated.some((p, i) => p !== clean[i]);
    if (changed) safeWrite(KEY.projects, migrated);
    return migrated;
  }
  const demo = createDemoProject(BUILTIN_ACTORS[0]);
  safeWrite(KEY.projects, [demo]);
  safeWrite(KEY.currentProject, demo.id);
  return [demo];
}

export function saveProjects(projects: Project[]) {
  safeWrite(KEY.projects, projects);
}

export function loadCurrentProjectId(): string | null {
  return safeRead<string | null>(KEY.currentProject, null);
}

export function saveCurrentProjectId(id: string) {
  safeWrite(KEY.currentProject, id);
}
