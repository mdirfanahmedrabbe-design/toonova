// Stage 3 multi-track timeline: data model, editing operations, storage, and the
// auto-edit builder that turns a saved scene plan (+ edit decision list) into a timeline.
import type { DialogueLine, EditPlan, PlanScene, Resident, ScenePlan } from '../world/types';
import { correctBengali, correctTitle } from '../spell';
import { estimateSpeechDuration, speechPlan, type VowelShape } from './voice';
import type { DialogueSlot } from './villageRender';

export type TrackKind = 'video' | 'overlay' | 'text' | 'voice' | 'music' | 'sfx';
export type ClipKind = 'scene' | 'image' | 'video' | 'text' | 'audio';
export type TransitionKind = 'cut' | 'fade' | 'slide';

export const TRACK_ORDER: TrackKind[] = ['video', 'overlay', 'text', 'voice', 'music', 'sfx'];
export const TRACK_INFO: Record<TrackKind, { label: string; hint: string; color: string }> = {
  video: { label: 'Video', hint: 'Scene clips from the saved plan', color: '#FF7A66' },
  overlay: { label: 'Overlay / PiP', hint: 'Images and picture-in-picture', color: '#FFD166' },
  text: { label: 'Titles & captions', hint: 'Title card and Bangla captions', color: '#A78BFA' },
  voice: { label: 'Voice', hint: 'Per-character dialogue and narration', color: '#5EE6B8' },
  music: { label: 'Music', hint: 'Music bed', color: '#6BB7FF' },
  sfx: { label: 'Sound effects', hint: 'Short sound effects', color: '#FF9A62' },
};

export interface ClipFilter {
  brightness: number; // 0.4..1.8 (1 = normal)
  contrast: number; // 0.4..1.8
  saturation: number; // 0..2
  tint: string; // hex
  tintAmount: number; // 0..0.5
}

export interface TextStyle {
  fontFamily: 'bengali' | 'display';
  fontSize: number;
  color: string;
  bg: string;
  bgOpacity: number;
  position: 'top' | 'center' | 'bottom';
  bold: boolean;
  align: 'left' | 'center' | 'right';
}

export interface ZoomKey {
  t: number; // seconds from clip start
  scale: number;
  x: number; // pan in logical px (-120..120)
  y: number;
}

export interface TimelineClip {
  id: string;
  track: TrackKind;
  kind: ClipKind;
  name: string;
  start: number;
  duration: number;
  inPoint: number;
  // Scene clip.
  scene?: PlanScene;
  showTitleCard?: boolean;
  burnSubtitles?: boolean;
  // Text clip.
  text?: string;
  speaker?: string;
  textStyle?: TextStyle;
  // Voice clip.
  residentId?: string;
  emotion?: string;
  voiceRole?: 'dialogue' | 'narration';
  voicePresetId?: string;
  voicePitch?: number;
  voiceRate?: number;
  // Media / audio.
  src?: string;
  mime?: string;
  sfxId?: string;
  // Visual controls.
  x?: number; // overlay position 0..1 of frame width (default 0.5)
  y?: number; // overlay position 0..1 of frame height (default 0.5)
  scale?: number; // overlay scale (1 = 30% of frame width)
  rotation?: number; // degrees (overlay)
  opacity: number; // 0..1
  volume: number; // 0..1
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  transition: TransitionKind; // transition INTO this clip (video/overlay)
  filter: ClipFilter;
  zoom?: ZoomKey[];
}

export interface TimelineDoc {
  id: string;
  name: string;
  projectId: string;
  planId?: string;
  planTitle?: string;
  createdAt: number;
  updatedAt: number;
  fps: number;
  width: number;
  height: number;
  duration: number;
  clips: TimelineClip[];
  background: string;
  source: 'auto-edit' | 'manual';
  editPlanId?: string;
  notes: string[];
}

export function uidT(prefix = 'clip'): string {
  const r = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${r}`;
}

export function defaultFilter(): ClipFilter {
  return { brightness: 1, contrast: 1, saturation: 1, tint: '#FFE3B8', tintAmount: 0 };
}

export function defaultTextStyle(overrides: Partial<TextStyle> = {}): TextStyle {
  return {
    fontFamily: 'bengali',
    fontSize: 34,
    color: '#FFF8EC',
    bg: '#0E0B16',
    bgOpacity: 0.78,
    position: 'bottom',
    bold: true,
    align: 'center',
    ...overrides,
  };
}

export function clampNum(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Number.isFinite(n) ? n : min));
}

export function timelineDuration(clips: TimelineClip[]): number {
  return Math.max(1, ...clips.map((c) => c.start + c.duration));
}

export function sortClips(clips: TimelineClip[]): TimelineClip[] {
  return [...clips].sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
}

const VISUAL_TRACKS: TrackKind[] = ['video', 'overlay', 'text'];
const AUDIO_TRACKS: TrackKind[] = ['voice', 'music', 'sfx'];

export function canMoveToTrack(clip: TimelineClip, target: TrackKind): boolean {
  if (clip.track === target) return true;
  if (clip.kind === 'scene') return false;
  if (clip.kind === 'text') return target === 'text' || target === 'overlay';
  if (clip.kind === 'image' || clip.kind === 'video') return target === 'overlay' || target === 'video';
  if (clip.kind === 'audio') return AUDIO_TRACKS.includes(target) && target !== 'sfx' ? target === 'voice' || target === 'music' : target === 'sfx' || target === 'voice' || target === 'music';
  return VISUAL_TRACKS.includes(target);
}

/* ------------------------------- Editing ops ------------------------------- */

export function addClip(doc: TimelineDoc, clip: TimelineClip): TimelineDoc {
  const clips = sortClips([...doc.clips, clip]);
  return { ...doc, clips, duration: timelineDuration(clips), updatedAt: Date.now() };
}

export function removeClip(doc: TimelineDoc, clipId: string): TimelineDoc {
  const clips = doc.clips.filter((c) => c.id !== clipId);
  return { ...doc, clips, duration: timelineDuration(clips), updatedAt: Date.now() };
}

export function updateClip(doc: TimelineDoc, clipId: string, patch: Partial<TimelineClip>): TimelineDoc {
  const clips = doc.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c));
  return { ...doc, clips, duration: timelineDuration(clips), updatedAt: Date.now() };
}

export function moveClip(doc: TimelineDoc, clipId: string, newStart: number, newTrack?: TrackKind): TimelineDoc {
  const clips = doc.clips.map((c) => {
    if (c.id !== clipId) return c;
    const track = newTrack && canMoveToTrack(c, newTrack) ? newTrack : c.track;
    return { ...c, start: Math.max(0, Math.round(newStart * 24) / 24), track };
  });
  return { ...doc, clips: sortClips(clips), duration: timelineDuration(clips), updatedAt: Date.now() };
}

/** Trim one edge of a clip. newTime is on the timeline in seconds. */
export function trimClip(doc: TimelineDoc, clipId: string, edge: 'start' | 'end', newTime: number): TimelineDoc {
  const clips = doc.clips.map((c) => {
    if (c.id !== clipId) return c;
    if (edge === 'end') {
      const duration = Math.max(0.2, newTime - c.start);
      return { ...c, duration };
    }
    const end = c.start + c.duration;
    const start = clampNum(newTime, 0, end - 0.2);
    const delta = start - c.start;
    const minIn = c.kind === 'scene' || c.kind === 'video' ? 0 : 0;
    const maxDelta = c.inPoint - minIn;
    const useDelta = Math.max(delta, -maxDelta);
    return { ...c, start: c.start + useDelta, inPoint: Math.max(0, c.inPoint + useDelta), duration: c.duration - useDelta };
  });
  return { ...doc, clips: sortClips(clips), duration: timelineDuration(clips), updatedAt: Date.now() };
}

/** Split a clip at timeline time; returns the new doc and the new second clip id. */
export function splitClip(doc: TimelineDoc, clipId: string, time: number): { doc: TimelineDoc; newId: string | null } {
  const c = doc.clips.find((x) => x.id === clipId);
  if (!c) return { doc, newId: null };
  const t = Math.round(time * 24) / 24;
  if (t <= c.start + 0.12 || t >= c.start + c.duration - 0.12) return { doc, newId: null };
  const offset = t - c.start;
  const first: TimelineClip = { ...c, duration: offset, fadeOut: 0 };
  const second: TimelineClip = {
    ...c,
    id: uidT(c.kind),
    name: c.name,
    start: t,
    duration: c.duration - offset,
    inPoint: c.inPoint + offset,
    transition: 'cut',
    fadeIn: 0,
    zoom: c.zoom ? c.zoom.filter((k) => k.t >= offset).map((k) => ({ ...k, t: k.t - offset })) : undefined,
  };
  const clips = sortClips([...doc.clips.filter((x) => x.id !== clipId), first, second]);
  return { doc: { ...doc, clips, duration: timelineDuration(clips), updatedAt: Date.now() }, newId: second.id };
}

export function duplicateClip(doc: TimelineDoc, clipId: string): { doc: TimelineDoc; newId: string | null } {
  const c = doc.clips.find((x) => x.id === clipId);
  if (!c) return { doc, newId: null };
  const copy: TimelineClip = { ...c, id: uidT(c.kind), start: c.start + c.duration };
  return { doc: addClip(doc, copy), newId: copy.id };
}

/* --------------------------------- Storage --------------------------------- */

const STORE_KEY = 'toonova.timelines.v1';
const EVENT = 'toonova:timelines';

function readAll(): Record<string, TimelineDoc> {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, TimelineDoc>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(all: Record<string, TimelineDoc>): { ok: boolean; error?: string } {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(all));
    return { ok: true };
  } catch {
    // Retry without large embedded media so the timeline still saves.
    try {
      const slim: Record<string, TimelineDoc> = {};
      for (const [k, doc] of Object.entries(all)) {
        slim[k] = { ...doc, clips: doc.clips.map((c) => (c.src && c.src.length > 40000 ? { ...c, src: undefined } : c)) };
      }
      localStorage.setItem(STORE_KEY, JSON.stringify(slim));
      return { ok: true, error: 'Large uploaded media was not saved (browser storage is full). Scene clips, voice, captions and settings were saved.' };
    } catch {
      return { ok: false, error: 'Browser storage is full. Export or remove large media clips, then save again.' };
    }
  }
}

export function loadTimeline(projectId: string): TimelineDoc | null {
  return readAll()[projectId] || null;
}

export function listTimelines(): Record<string, TimelineDoc> {
  return readAll();
}

export function saveTimeline(doc: TimelineDoc): { ok: boolean; error?: string } {
  const all = readAll();
  const stamped = { ...doc, updatedAt: Date.now() };
  all[doc.projectId] = stamped;
  const res = writeAll(all);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
  return res;
}

export function deleteTimeline(projectId: string) {
  const all = readAll();
  delete all[projectId];
  writeAll(all);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

/* ----------------------------- Dialogue schedule ---------------------------- */

const NARRATOR_TRAITS = { presetId: 'gram-golpo' as const, pitch: 1.02, rate: 0.92 };

export function resolveResidentByName(name: string, residents: Map<string, Resident>): Resident | undefined {
  if (!name) return undefined;
  for (const r of residents.values()) {
    if (r.name === name) return r;
  }
  const clean = name.trim();
  for (const r of residents.values()) {
    if (r.name.includes(clean) || clean.includes(r.name)) return r;
  }
  return undefined;
}

function lineResident(line: DialogueLine, scene: PlanScene, residents: Map<string, Resident>): Resident | undefined {
  if (line.characterId) {
    const byId = residents.get(line.characterId);
    if (byId) return byId;
  }
  const byName = resolveResidentByName(line.speaker, residents);
  if (byName) return byName;
  // Fallback: match speaker to one of the scene's characters by characterNames index.
  const idx = scene.characterNames.findIndex((n) => n === line.speaker || n.includes(line.speaker) || line.speaker.includes(n));
  if (idx >= 0 && scene.characterIds[idx]) return residents.get(scene.characterIds[idx]);
  return undefined;
}

/** Build voice + caption timing for a scene clip. Times are local to the scene (start at 0). */
export function sceneDialogueSchedule(scene: PlanScene, residents: Map<string, Resident>, maxDuration?: number): DialogueSlot[] {
  const total = Math.max(0.5, maxDuration ?? scene.duration);
  const lines = scene.dialogue || [];
  const slots: DialogueSlot[] = [];

  if (!lines.length) {
    const narration = correctBengali(String(scene.narration || scene.summary || '').trim());
    if (!narration) return [];
    const est = estimateSpeechDuration(narration, NARRATOR_TRAITS, scene.emotion || '');
    const dur = clampNum(est, 0.6, Math.max(0.6, total - 0.5));
    return [{ index: 0, lineIndex: 0, speaker: '', text: narration, emotion: scene.emotion || '', start: 0.35, duration: dur, isNarration: true }];
  }

  const items = lines.map((line) => {
    const res = lineResident(line, scene, residents);
    const traits = res?.voiceTraits || NARRATOR_TRAITS;
    const text = correctBengali(line.text);
    const emotion = line.emotion || scene.emotion || '';
    const est = estimateSpeechDuration(text, traits, emotion);
    return { line, res, traits, text, emotion, est };
  });
  const gap = 0.24;
  const lead = 0.35;
  const tail = 0.35;
  const need = items.reduce((s, it) => s + it.est, 0) + gap * (items.length - 1);
  const avail = Math.max(0.5, total - lead - tail);
  const scale = Math.min(1, avail / Math.max(0.01, need));
  let cursor = lead;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const dur = Math.max(0.35, it.est * scale);
    if (cursor + dur > total - 0.05) break;
    slots.push({
      index: i,
      lineIndex: i,
      speaker: it.res?.name || it.line.speaker || correctTitle(scene.characterNames[0] || ''),
      residentId: it.res?.id,
      text: it.text,
      emotion: it.emotion,
      action: it.line.action,
      start: cursor,
      duration: dur,
    });
    cursor += dur + gap * scale;
  }
  return slots;
}

/** Mouth-shape plan for a narration slot (not tied to a resident). */
export function slotLipTraits(resident: Resident | undefined): { presetId: Resident['voiceTraits']['presetId']; pitch: number; rate: number } {
  if (resident) return { presetId: resident.voiceTraits.presetId, pitch: resident.voiceTraits.pitch, rate: resident.voiceTraits.rate };
  return NARRATOR_TRAITS;
}

/* ------------------------------ Auto-edit builder --------------------------- */

const OUTDOOR = new Set(['paddy-field', 'trees', 'pond', 'brick-road', 'tube-well', 'yard', 'vegetable-garden', 'bamboo-grove', 'river']);

function moodFilter(emotion: string): ClipFilter {
  const e = (emotion || '').toLowerCase();
  if (/খুশি|আনন্দ|হাসি|happy|joy|warm|cheer|love/.test(e)) return { brightness: 1.04, contrast: 1.04, saturation: 1.1, tint: '#FFD166', tintAmount: 0.06 };
  if (/দুঃখ|কষ্ট|বিষণ্ন|কাঁদ|sad|cry|sorry|grief/.test(e)) return { brightness: 0.94, contrast: 1.03, saturation: 0.86, tint: '#6BB7FF', tintAmount: 0.1 };
  if (/রাগ|বিরক্ত|angry|mad|firm/.test(e)) return { brightness: 1.0, contrast: 1.1, saturation: 1.06, tint: '#FF7A66', tintAmount: 0.07 };
  if (/অবাক|আশ্চর্য|ভয়|surprised|shock|fear/.test(e)) return { brightness: 1.05, contrast: 1.05, saturation: 1.04, tint: '#A78BFA', tintAmount: 0.06 };
  return { brightness: 1.02, contrast: 1.02, saturation: 1.04, tint: '#FFE3B8', tintAmount: 0.03 };
}

function mapTransition(raw: string | undefined, index: number): TransitionKind {
  const s = String(raw || '').toLowerCase();
  if (/slide|push|wipe|স্লাইড/.test(s)) return 'slide';
  if (/fade|dip|dissolve|soft|ফেড/.test(s)) return 'fade';
  if (/cut|কাট/.test(s)) return 'cut';
  return index === 0 ? 'cut' : index % 2 === 0 ? 'fade' : 'cut';
}

export interface AutoEditOptions {
  editPlan?: EditPlan | null;
  includeMusic?: boolean;
  includeSfx?: boolean;
  includeCaptions?: boolean;
  titleCard?: boolean;
}

export function buildAutoEditTimeline(plan: ScenePlan, opts: AutoEditOptions = {}): TimelineDoc {
  const now = Date.now();
  const projectId = plan.projectId || 'default';
  const residents = new Map<string, Resident>();
  // Load world lazily-safe (localStorage may be absent in tests).
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('toonova.world.v1') : null;
    const world = raw ? (JSON.parse(raw) as { residents?: Resident[] }) : null;
    for (const r of world?.residents || []) residents.set(r.id, r);
  } catch {
    /* ignore */
  }
  const editCuts = opts.editPlan?.cuts || [];
  const clips: TimelineClip[] = [];
  const notes: string[] = [];
  let cursor = 0;
  let firstClipId = '';

  // 1) Video track: one scene clip per storyboard scene with trims + transitions from the EDL.
  const sceneClips: { clip: TimelineClip; scene: PlanScene }[] = [];
  plan.scenes.forEach((scene, i) => {
    const cut = editCuts.find((c) => c.sceneIndex === scene.index);
    const inPoint = cut && Number.isFinite(cut.inPoint) ? clampNum(cut.inPoint, 0, Math.max(0, scene.duration - 0.5)) : 0;
    const maxDur = Math.max(0.5, scene.duration - inPoint);
    const cutDur = cut && Number.isFinite(cut.duration) ? clampNum(cut.duration, 0.5, maxDur) : maxDur;
    const hasPrev = i > 0;
    const transition: TransitionKind = hasPrev ? mapTransition(cut?.transition, i) : 'cut';
    const nextCut = plan.scenes[i + 1] ? editCuts.find((c) => c.sceneIndex === plan.scenes[i + 1].index) : undefined;
    const nextTransition: TransitionKind = plan.scenes[i + 1] ? mapTransition(nextCut?.transition, i + 1) : 'cut';
    const dir = i % 2 === 0 ? 1 : -1;
    const clip: TimelineClip = {
      id: uidT('scene'),
      track: 'video',
      kind: 'scene',
      name: `Scene ${scene.index}: ${correctTitle(scene.title || scene.locationNameBn || 'Scene')}`,
      start: cursor,
      duration: cutDur,
      inPoint,
      scene: { ...scene, title: correctTitle(scene.title), summary: correctBengali(scene.summary), narration: correctBengali(scene.narration), dialogue: scene.dialogue.map((d) => ({ ...d, text: correctBengali(d.text) })) },
      opacity: 1,
      volume: 1,
      fadeIn: transition === 'fade' ? 0.32 : 0,
      fadeOut: nextTransition === 'fade' ? 0.32 : 0,
      transition,
      filter: moodFilter(scene.emotion),
      zoom: [
        { t: 0, scale: 1.04, x: 0, y: 0 },
        { t: cutDur, scale: 1.1, x: dir * 14, y: -5 },
      ],
      showTitleCard: false,
    };
    if (!firstClipId) firstClipId = clip.id;
    clips.push(clip);
    sceneClips.push({ clip, scene });
    cursor += cutDur;
  });
  if (!firstClipId) cursor = 1;

  // 2) Voice + captions per scene, timed inside each scene clip.
  let captionCount = 0;
  let voiceCount = 0;
  for (const { clip, scene } of sceneClips) {
    // Schedule on the full scene timeline, then map to the trimmed clip window.
    const slots = sceneDialogueSchedule(scene, residents);
    for (const slot of slots) {
      const sceneStart = Math.max(slot.start, clip.inPoint);
      const sceneEnd = Math.min(slot.start + slot.duration, clip.inPoint + clip.duration);
      const dur = sceneEnd - sceneStart;
      if (dur < 0.25) continue;
      const tlStart = clip.start + (sceneStart - clip.inPoint);
      const res = slot.residentId ? residents.get(slot.residentId) : undefined;
      const traits = slotLipTraits(res);
      if (opts.includeCaptions !== false) {
        clips.push({
          id: uidT('cap'),
          track: 'text',
          kind: 'text',
          name: `Caption · ${slot.speaker || 'Narration'}`,
          start: Number(tlStart.toFixed(3)),
          duration: Math.max(0.4, Number((dur + 0.12).toFixed(3))),
          inPoint: 0,
          text: slot.text,
          speaker: slot.speaker || undefined,
          textStyle: defaultTextStyle({ fontSize: 30, bgOpacity: 0.8, position: 'bottom', color: '#FFF8EC', bg: '#0E0B16' }),
          opacity: 1,
          volume: 1,
          fadeIn: 0.08,
          fadeOut: 0.08,
          transition: 'cut',
          filter: defaultFilter(),
        });
        captionCount++;
      }
      clips.push({
        id: uidT('voice'),
        track: 'voice',
        kind: 'audio',
        name: `Voice · ${slot.speaker || 'Narrator'}`,
        start: Number(tlStart.toFixed(3)),
        duration: Math.max(0.4, Number(dur.toFixed(3))),
        inPoint: 0,
        text: slot.text,
        speaker: slot.speaker || undefined,
        residentId: slot.residentId,
        emotion: slot.emotion,
        voiceRole: slot.isNarration ? 'narration' : 'dialogue',
        voicePresetId: traits.presetId,
        voicePitch: traits.pitch,
        voiceRate: traits.rate,
        opacity: 1,
        volume: 1,
        fadeIn: 0.03,
        fadeOut: 0.06,
        transition: 'cut',
        filter: defaultFilter(),
      });
      voiceCount++;
    }
  }

  // 3) Title card clip on the titles track.
  if (opts.titleCard !== false) {
    const firstDur = sceneClips[0]?.clip.duration || 3;
    clips.push({
      id: uidT('title'),
      track: 'text',
      kind: 'text',
      name: 'Title card',
      start: 0.12,
      duration: clampNum(Math.min(2.7, firstDur - 0.2), 1.2, 2.7),
      inPoint: 0,
      text: correctTitle(plan.title || 'বাংলা গ্রাম কার্টুন গল্প'),
      textStyle: defaultTextStyle({ fontSize: 56, color: '#FFF6E4', bg: '#0E0B16', bgOpacity: 0.55, position: 'center', bold: true, align: 'center' }),
      opacity: 1,
      volume: 1,
      fadeIn: 0.35,
      fadeOut: 0.4,
      transition: 'cut',
      filter: defaultFilter(),
    });
  }

  // 4) Music bed across the full timeline.
  const musicWanted = opts.includeMusic !== false && !/no music|without music|গান\s*নয়|গান\s*ছাড়া|সংগীত\s*নয়/i.test(plan.sourceInstruction || '');
  if (musicWanted) {
    clips.push({
      id: uidT('music'),
      track: 'music',
      kind: 'audio',
      name: 'Music · gentle village flute bed',
      start: 0,
      duration: cursor,
      inPoint: 0,
      sfxId: 'flute-bed',
      opacity: 1,
      volume: 0.3,
      fadeIn: 1.2,
      fadeOut: 1.6,
      transition: 'cut',
      filter: defaultFilter(),
    });
    notes.push('Music bed: original gentle flute + tanpura-style pad loop, generated in the browser (no external audio file).');
  }

  // 5) SFX cues at scene starts, transitions and the ending.
  if (opts.includeSfx !== false) {
    let sfxCount = 0;
    sceneClips.forEach(({ clip, scene }, i) => {
      const cues: string[] = [];
      if (clip.transition === 'fade' || clip.transition === 'slide') cues.push('whoosh');
      if (OUTDOOR.has(scene.locationId) && (i === 0 || i % 2 === 1)) cues.push('birds');
      if (/খুশি|আনন্দ|হাসি|happy|joy|cheer/.test(scene.emotion || '') && i === sceneClips.length - 1) cues.push('chime');
      if (!cues.length && i === sceneClips.length - 1) cues.push('chime');
      for (const cue of cues.slice(0, 2)) {
        clips.push({
          id: uidT('sfx'),
          track: 'sfx',
          kind: 'audio',
          name: `SFX · ${cue}`,
          start: Number((clip.start + 0.04).toFixed(3)),
          duration: cue === 'chime' ? 1.6 : cue === 'birds' ? 2.2 : 0.8,
          inPoint: 0,
          sfxId: cue,
          opacity: 1,
          volume: 0.42,
          fadeIn: 0.05,
          fadeOut: 0.12,
          transition: 'cut',
          filter: defaultFilter(),
        });
        sfxCount++;
      }
    });
    if (sfxCount) notes.push(`${sfxCount} sound-effect cues (browser-synthesised whoosh, birds, chime).`);
  }

  notes.unshift(`Auto-edited from scene plan “${plan.title}” with ${plan.scenes.length} scene clips, ${voiceCount} voice clips and ${captionCount} captions.`);
  notes.push('Voice plan: each line uses the speaker resident’s permanent Bengali voice id with emotion pitch and speed. Real Bengali TTS (free Google Bengali voice through the project TTS proxy, or a public relay) is fetched and cached per line; the synthetic cartoon voice is the fallback. Export renders offline at 30 fps frame by frame.');

  const sorted = sortClips(clips);
  return {
    id: uidT('timeline'),
    name: `${plan.title} — auto edit`,
    projectId,
    planId: plan.id,
    planTitle: plan.title,
    createdAt: now,
    updatedAt: now,
    fps: 30,
    width: 1280,
    height: 720,
    duration: timelineDuration(sorted),
    clips: sorted,
    background: '#0E0B16',
    source: 'auto-edit',
    editPlanId: opts.editPlan?.id,
    notes,
  };
}

/** A small, honest text summary of the EDL that was applied to the timeline. */
export function describeTimeline(doc: TimelineDoc): string[] {
  const count = (t: TrackKind) => doc.clips.filter((c) => c.track === t).length;
  const dur = doc.clips.filter((c) => c.kind === 'scene').reduce((s, c) => s + c.duration, 0);
  return [
    `Duration ${doc.duration.toFixed(1)}s · ${count('video')} scene clips (${dur.toFixed(1)}s), ${count('overlay')} overlays, ${count('text')} text clips, ${count('voice')} voice clips, ${count('music')} music, ${count('sfx')} SFX.`,
  ];
}

export type { VowelShape };
export { speechPlan };
