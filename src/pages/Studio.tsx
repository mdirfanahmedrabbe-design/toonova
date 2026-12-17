import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  Clapperboard,
  Copy,
  Crown,
  Download,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Music2,
  Pencil,
  Plus,
  Smile,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import type {
  Actor,
  Expression,
  Keyframe,
  Layer,
  MouthShape,
  Profile,
  Project,
  SelectedKey,
  ToastMessage,
  TrackId,
} from '../types';
import {
  BG_PRESETS,
  BODY_OPTIONS,
  EXPRESSION_OPTIONS,
  HAIR_OPTIONS,
  MOUTH_SHAPES,
  OUTFIT_OPTIONS,
  backgroundPreset,
  defaultPose,
  residentToActor,
  villageBackground,
} from '../lib/actorData';
import { VILLAGE_LOCATIONS } from '../lib/villageStyle';
import { useWorld } from '../lib/world/store';
import { LocationThumb } from '../components/VillageLocationCanvas';
import { clamp } from '../lib/color';
import {
  createBlankProject,
  loadActors,
  loadCurrentProjectId,
  loadProjects,
  saveCustomActors,
  saveCurrentProjectId,
  saveProjects,
} from '../lib/defaultData';
import { analyzeAudioBuffer, createDemoVoiceWav, decodeAudioBlob } from '../lib/lipsync';
import { ensureImage } from '../lib/stageRender';
import {
  TRACK_META,
  changeDuration,
  changeFps,
  evalBackground,
  evalNumber,
  evalPose,
  evalStep,
  formatSeconds,
  moveKey,
  removeKey,
  sceneAt,
  setTrackValue,
  snapTime,
  uid,
  upsertKey,
} from '../lib/timeline';
import { ActorAvatar } from '../components/ActorCanvas';
import { ActorBuilder } from '../components/ActorBuilder';
import { ExportDialog } from '../components/ExportDialog';
import { Logo } from '../components/Logo';
import { Stage, type StageSelection } from '../components/Stage';
import { Timeline } from '../components/Timeline';

const FREE_SCENE_LIMIT = 3;
const FREE_ACTOR_LIMIT = 3;
const MAX_ASSET_BYTES = 2 * 1024 * 1024;
const MAX_AUDIO_BYTES = 3.5 * 1024 * 1024;

export interface StudioProps {
  profile: Profile;
  onGoHome: () => void;
  onGoPricing: () => void;
}

function initialStudioState() {
  const projects = loadProjects();
  const cid = loadCurrentProjectId();
  return { projects, project: projects.find((p) => p.id === cid) ?? projects[0] };
}

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  return (
    <label className="range-field">
      <span className="range-label">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <b>{format ? format(value) : Math.round(value)}</b>
    </label>
  );
}

function InspectorSection({
  title,
  icon,
  aside,
  children,
}: {
  title: string;
  icon?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="insp-section">
      <div className="insp-head">
        <h3>{icon}{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function ExpressionGlyph({ id }: { id: Expression }) {
  const eye = (cx: number) => <circle cx={cx} cy="10.2" r="1.05" fill="currentColor" stroke="none" />;
  let inner: ReactNode;
  switch (id) {
    case 'happy':
      inner = (
        <>
          <path d="M7 10.6q1.7-1.7 3.4 0M13.6 10.6q1.7-1.7 3.4 0" />
          <path d="M8 14.1q4 3.9 8 0" />
          <path d="M6.6 9.2 9 8.4M17.4 9.2 15 8.4" opacity="0.55" />
          <path d="M6.7 13.5q1 1 1.6 1.8M17.3 13.5q-1 1-1.6 1.8" opacity="0.5" />
        </>
      );
      break;
    case 'sad':
      inner = (
        <>
          {eye(8.9)}{eye(15.1)}
          <path d="M7.2 7.5 10.1 8.6M16.8 7.5 13.9 8.6" />
          <path d="M8.5 16.7q3.5-3.7 7 0" />
        </>
      );
      break;
    case 'angry':
      inner = (
        <>
          {eye(8.9)}{eye(15.1)}
          <path d="M7.1 7.1 10.2 8.8M16.9 7.1 13.8 8.8" />
          <path d="M8.5 16.4q3.5-2.8 7 0" />
        </>
      );
      break;
    case 'surprised':
      inner = (
        <>
          <circle cx="8.9" cy="10.4" r="1.5" />
          <circle cx="15.1" cy="10.4" r="1.5" />
          <path d="M7.2 6.8q1.6-1.2 3.2-.4M16.8 6.8q-1.6-1.2-3.2-.4" />
          <ellipse cx="12" cy="15.6" rx="1.7" ry="2.2" />
        </>
      );
      break;
    case 'blink':
      inner = (
        <>
          <path d="M7 10.3q1.8 1.4 3.6 0M13.4 10.3q1.8 1.4 3.6 0" />
          <path d="M9.3 15.4q2.7 1 5.4 0" />
        </>
      );
      break;
    case 'browsUp':
      inner = (
        <>
          {eye(8.9)}{eye(15.1)}
          <path d="M7.2 6.6q1.8-1.4 3.6-.2M16.8 6.6q-1.8-1.4-3.6-.2" />
          <path d="M9.3 15.2q2.7 1.2 5.4 0" />
        </>
      );
      break;
    default:
      inner = (
        <>
          {eye(8.9)}{eye(15.1)}
          <path d="M7.4 8.1q1.5-.6 3-.2M16.6 8.1q-1.5-.6-3-.2" />
          <path d="M9 15.2q3 1.5 6 0" />
        </>
      );
  }
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" />
      {inner}
    </svg>
  );
}

function MouthGlyph({ shape }: { shape: MouthShape }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  let inner: ReactNode;
  switch (shape) {
    case 'A':
      inner = <rect x="7.5" y="2.8" width="13" height="12.4" rx="6" fill="currentColor" opacity="0.85" stroke="none" />;
      break;
    case 'E':
      inner = <rect x="5.5" y="5" width="17" height="8" rx="4" fill="currentColor" opacity="0.85" stroke="none" />;
      break;
    case 'I':
      inner = <rect x="9" y="5" width="10" height="8" rx="4" fill="currentColor" opacity="0.85" stroke="none" />;
      break;
    case 'O':
      inner = <ellipse cx="14" cy="9" rx="5.6" ry="6.1" fill="currentColor" opacity="0.85" stroke="none" />;
      break;
    case 'U':
      inner = <ellipse cx="14" cy="9" rx="3.6" ry="4.5" fill="currentColor" opacity="0.85" stroke="none" />;
      break;
    case 'M':
      inner = <path d="M5 9q4.5 3.2 9 0t9 0" />;
      break;
    default:
      inner = <path d="M6 9q8 3.6 16 0" />;
  }
  return (
    <svg viewBox="0 0 28 18" width="26" height="17" {...common} aria-hidden="true">
      {inner}
    </svg>
  );
}

export function Studio({ profile, onGoHome, onGoPricing }: StudioProps) {
  const initRef = useRef<{ projects: Project[]; project: Project } | null>(null);
  if (!initRef.current) initRef.current = initialStudioState();
  const [projects, setProjects] = useState<Project[]>(initRef.current.projects);
  const projectsRef = useRef(projects);
  const [project, setProject] = useState<Project>(initRef.current.project);
  const projectRef = useRef(project);
  projectRef.current = project;
  const [actors, setActors] = useState<Actor[]>(() => loadActors());
  const actorsRef = useRef(actors);
  actorsRef.current = actors;

  const [currentTime, setCurrentTime] = useState(0);
  const currentTimeRef = useRef(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(false);
  const [loop, setLoop] = useState(true);
  const loopRef = useRef(true);
  loopRef.current = loop;
  const [onionSkin, setOnionSkin] = useState(false);
  const [selectedKey, setSelectedKey] = useState<SelectedKey | null>(null);
  const [selectedTrack, setSelectedTrack] = useState<TrackId>('expression');
  const [tlZoom, setTlZoom] = useState(1);
  const [selection, setSelection] = useState<StageSelection>({ actor: false, propId: null });

  const [leftTab, setLeftTab] = useState<'scenes' | 'actors' | 'assets'>('scenes');
  const [builder, setBuilder] = useState<{ initial: Actor | null } | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [saveState, setSaveState] = useState<'saving' | 'saved' | 'error'>('saved');
  const [savedAt, setSavedAt] = useState<number>(() => Date.now());
  const [audioBusy, setAudioBusy] = useState(false);
  const [lipInfo, setLipInfo] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement>(null);
  const clockRef = useRef({ startPerf: 0, startTime: 0 });
  const assetInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    setToast({ id: uid('toast'), text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const world = useWorld();
  const residentActors = useMemo(() => world.residents.map(residentToActor), [world.residents]);
  const allActors = useMemo(() => [...actors, ...residentActors], [actors, residentActors]);
  const [actorFilter, setActorFilter] = useState('');
  const filteredActors = useMemo(() => {
    const q = actorFilter.trim().toLowerCase();
    if (!q) return allActors;
    return allActors.filter((a) => a.name.toLowerCase().includes(q));
  }, [allActors, actorFilter]);
  const customActors = actors.filter((a) => !a.builtin);
  const canCreateActor = profile.plan === 'pro' || customActors.length < FREE_ACTOR_LIMIT;
  const canCreateScene = profile.plan === 'pro' || projects.length < FREE_SCENE_LIMIT;
  const scene = useMemo(() => sceneAt(project, currentTime), [project, currentTime]);
  const selectedLayer = selection.propId ? project.layers.find((l) => l.id === selection.propId) ?? null : null;

  /* ------------------------------ Persistence ------------------------------ */

  const saveNow = useCallback(
    (p: Project): boolean => {
      const stamped = { ...p, updatedAt: Date.now() };
      const prev = projectsRef.current;
      const exists = prev.some((x) => x.id === stamped.id);
      const next = exists ? prev.map((x) => (x.id === stamped.id ? stamped : x)) : [...prev, stamped];
      try {
        saveProjects(next);
        saveCurrentProjectId(stamped.id);
        projectsRef.current = next;
        setProjects(next);
        setSaveState('saved');
        setSavedAt(Date.now());
        return true;
      } catch (err) {
        console.error('Toonova save failed', err);
        setSaveState('error');
        showToast('Browser storage is full. Remove a large image or audio clip so saves can continue.', 'error');
        return false;
      }
    },
    [showToast],
  );

  useEffect(() => {
    setSaveState('saving');
    const id = window.setTimeout(() => {
      const ok = saveNow(project);
      if (ok) setSaveState('saved');
    }, 450);
    return () => window.clearTimeout(id);
  }, [project, saveNow]);

  useEffect(() => {
    const flush = () => {
      try {
        const p = { ...projectRef.current, updatedAt: Date.now() };
        const prev = projectsRef.current;
        const next = prev.some((x) => x.id === p.id) ? prev.map((x) => (x.id === p.id ? p : x)) : [...prev, p];
        saveProjects(next);
        saveCurrentProjectId(p.id);
      } catch {
        /* storage unavailable */
      }
    };
    window.addEventListener('beforeunload', flush);
    // Also flush when the editor unmounts (for example, when the logo returns home).
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  /* -------------------------------- Playback ------------------------------- */

  const pausePlayback = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    audioRef.current?.pause();
  }, []);

  const seekTo = useCallback((t: number) => {
    const p = projectRef.current;
    const nt = clamp(t, 0, p.duration);
    currentTimeRef.current = nt;
    setCurrentTime(nt);
    clockRef.current = { startPerf: performance.now(), startTime: nt };
    const a = audioRef.current;
    if (a && p.audio) {
      try {
        a.currentTime = Math.min(nt, Math.max(0, p.audio.duration - 0.02));
      } catch {
        /* metadata may not be ready */
      }
      if (isPlayingRef.current) void a.play().catch(() => undefined);
    }
  }, []);

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      pausePlayback();
      return;
    }
    const p = projectRef.current;
    let start = currentTimeRef.current;
    if (start >= p.duration - 0.02) start = 0;
    clockRef.current = { startPerf: performance.now(), startTime: start };
    currentTimeRef.current = start;
    setCurrentTime(start);
    isPlayingRef.current = true;
    setIsPlaying(true);
    const a = audioRef.current;
    if (a && p.audio) {
      try {
        a.currentTime = Math.min(start, Math.max(0, p.audio.duration - 0.02));
      } catch {
        /* ignore */
      }
      void a.play().catch(() => undefined);
    }
  }, [pausePlayback]);

  const restartPlayback = useCallback(() => {
    pausePlayback();
    seekTo(0);
  }, [pausePlayback, seekTo]);

  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    const tick = () => {
      const p = projectRef.current;
      const dur = p.duration;
      const clock = clockRef.current;
      const t = clock.startTime + (performance.now() - clock.startPerf) / 1000;
      if (t >= dur) {
        if (loopRef.current) {
          clockRef.current = { startPerf: performance.now(), startTime: 0 };
          currentTimeRef.current = 0;
          setCurrentTime(0);
          const a = audioRef.current;
          if (a && p.audio) {
            try { a.currentTime = 0; } catch { /* ignore */ }
            void a.play().catch(() => undefined);
          }
        } else {
          currentTimeRef.current = dur;
          setCurrentTime(dur);
          isPlayingRef.current = false;
          setIsPlaying(false);
          audioRef.current?.pause();
          return;
        }
      } else {
        currentTimeRef.current = t;
        setCurrentTime(t);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  const resetEditingState = useCallback(() => {
    pausePlayback();
    currentTimeRef.current = 0;
    setCurrentTime(0);
    clockRef.current = { startPerf: performance.now(), startTime: 0 };
    setSelectedKey(null);
    setSelectedTrack('expression');
    setSelection({ actor: false, propId: null });
    setTlZoom(1);
  }, [pausePlayback]);

  /* ------------------------------ Keyframes -------------------------------- */

  const editTrack = useCallback(
    (track: TrackId, value: unknown) => {
      if (isPlayingRef.current) pausePlayback();
      const fps = projectRef.current.fps;
      const time = snapTime(currentTimeRef.current, fps);
      setSelectedTrack(track);
      setProject((p) => {
        const res = upsertKey(p.tracks[track] as Keyframe<unknown>[], time, value, uid());
        return setTrackValue(p, track, res.keys);
      });
    },
    [pausePlayback],
  );

  const handleAddKey = useCallback(
    (track: TrackId, time?: number) => {
      const p = projectRef.current;
      const t = Math.min(p.duration, snapTime(time ?? currentTimeRef.current, p.fps));
      const keys = p.tracks[track] as Keyframe<unknown>[];
      const existing = keys.find((k) => Math.abs(k.time - t) < 0.0008);
      if (existing) {
        setSelectedTrack(track);
        setSelectedKey({ track, id: existing.id });
        showToast('A key already exists at this frame. Drag it or change its value.');
        return;
      }
      let value: unknown;
      switch (track) {
        case 'pose':
          value = evalPose(p.tracks.pose, t, defaultPose(p.actor));
          break;
        case 'jaw':
          value = clamp(evalNumber(p.tracks.jaw, t, 0), 0, 1);
          break;
        case 'mouth':
          value = evalStep(p.tracks.mouth, t, 'closed');
          break;
        case 'expression':
          value = evalStep(p.tracks.expression, t, 'neutral');
          break;
        case 'background':
          value = evalBackground(p.tracks.background, t, villageBackground('tin-house'));
          break;
      }
      const id = uid();
      setProject((prev) => {
        const res = upsertKey(prev.tracks[track] as Keyframe<unknown>[], t, value, id);
        return setTrackValue(prev, track, res.keys);
      });
      setSelectedTrack(track);
      setSelectedKey({ track, id });
      const label = TRACK_META.find((m) => m.id === track)?.label ?? track;
      showToast(`Key added on ${label} at ${t.toFixed(2)}s.`, 'success');
    },
    [showToast],
  );

  const handleDeleteKey = useCallback(() => {
    if (!selectedKey) return;
    const { track, id } = selectedKey;
    setProject((p) => setTrackValue(p, track, removeKey(p.tracks[track] as Keyframe<unknown>[], id)));
    setSelectedKey(null);
    showToast('Keyframe deleted.');
  }, [selectedKey, showToast]);

  const handleMoveKey = useCallback((track: TrackId, id: string, time: number) => {
    setProject((p) => {
      const t = clamp(snapTime(time, p.fps), 0, p.duration);
      return setTrackValue(p, track, moveKey(p.tracks[track] as Keyframe<unknown>[], id, t));
    });
  }, []);

  const handleFpsChange = useCallback(
    (fps: number) => {
      pausePlayback();
      setProject((p) => changeFps(p, fps));
      setSelectedKey(null);
      showToast(`Frame rate set to ${fps} fps. Keys were snapped to the new frame grid.`);
    },
    [pausePlayback, showToast],
  );

  const handleDurationChange = useCallback((duration: number) => {
    setProject((p) => changeDuration(p, duration));
    setSelectedKey(null);
    if (currentTimeRef.current > duration) {
      currentTimeRef.current = duration;
      setCurrentTime(duration);
      clockRef.current = { startPerf: performance.now(), startTime: duration };
      audioRef.current?.pause();
    }
  }, []);

  /* ----------------------------- Stage editing ----------------------------- */

  const handleStagePose = useCallback(
    (pose: Parameters<typeof editTrack>[1]) => {
      editTrack('pose', pose);
    },
    [editTrack],
  );

  const updateLayer = useCallback((id: string, patch: Partial<Layer>) => {
    setProject((p) => ({
      ...p,
      layers: p.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      updatedAt: Date.now(),
    }));
  }, []);

  const handleMoveProp = useCallback(
    (id: string, x: number, y: number) => {
      updateLayer(id, { x, y });
    },
    [updateLayer],
  );

  const deleteLayer = useCallback(
    (id: string) => {
      setProject((p) => ({ ...p, layers: p.layers.filter((l) => l.id !== id), updatedAt: Date.now() }));
      setSelection((sel) => (sel.propId === id ? { actor: false, propId: null } : sel));
      showToast('Layer removed.');
    },
    [showToast],
  );

  const handleAssetFiles = async (files: File[]) => {
    if (!files.length) return;
    const allowed = ['image/png', 'image/svg+xml', 'image/jpeg', 'image/webp'];
    let added = 0;
    for (const file of files) {
      if (!allowed.includes(file.type)) {
        showToast(`${file.name} is not a PNG, SVG, JPG or WebP image.`, 'error');
        continue;
      }
      if (file.size > MAX_ASSET_BYTES) {
        showToast(`${file.name} is larger than 2 MB. Use a smaller image so it fits in browser storage.`, 'error');
        continue;
      }
      try {
        const src = await fileToDataUrl(file);
        const img = await ensureImage(src).catch(() => null);
        const w = img?.naturalWidth || 400;
        const h = img?.naturalHeight || 300;
        const ratio = Math.min(440 / Math.max(w, 1), 340 / Math.max(h, 1), 2.5);
        const layer: Layer = {
          id: uid('layer'),
          name: file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Image',
          src,
          type: 'front',
          x: 640,
          y: 340,
          width: Math.round(w * ratio),
          height: Math.round(h * ratio),
          rotation: 0,
          opacity: 1,
        };
        setProject((p) => ({ ...p, layers: [...p.layers, layer], updatedAt: Date.now() }));
        setSelection({ actor: false, propId: layer.id });
        setLeftTab('assets');
        added++;
      } catch {
        showToast(`Could not read ${file.name}.`, 'error');
      }
    }
    if (added > 0) showToast(`${added} image${added > 1 ? 's' : ''} added as layer${added > 1 ? 's' : ''}.`, 'success');
  };

  /* ------------------------------- Lip sync -------------------------------- */

  const runLipSync = async (blob: Blob, name: string) => {
    pausePlayback();
    setAudioBusy(true);
    setLipInfo('Listening for syllables…');
    await new Promise((r) => window.setTimeout(r, 50));
    try {
      const buffer = await decodeAudioBlob(blob);
      const fps = projectRef.current.fps;
      const result = analyzeAudioBuffer(buffer, fps);
      if (result.peak < 0.002) {
        setLipInfo(null);
        showToast('This clip is silent, so no lip sync keys were added.', 'error');
        return;
      }
      const dataUrl = await fileToDataUrl(blob);
      const audioDur = Math.min(120, buffer.duration);
      const targetDur = Math.min(120, Math.max(projectRef.current.duration, Math.ceil(audioDur * 2) / 2));
      setProject((p) => {
        const dur = Math.min(120, Math.max(p.duration, Math.ceil(audioDur * 2) / 2));
        return {
          ...p,
          duration: dur,
          audio: { name, dataUrl, duration: audioDur },
          tracks: {
            ...p.tracks,
            jaw: result.jaw.filter((k) => k.time <= dur),
            mouth: result.mouth.filter((k) => k.time <= dur),
          },
          updatedAt: Date.now(),
        };
      });
      setSelectedKey(null);
      setSelectedTrack('jaw');
      setCurrentTime((t) => Math.min(t, targetDur));
      currentTimeRef.current = Math.min(currentTimeRef.current, targetDur);
      setLipInfo(`Added ${result.jaw.length} jaw keys and ${result.mouth.length} mouth keys from ${audioDur.toFixed(1)}s of audio.`);
      showToast('Lip sync added. Press play to watch it.', 'success');
    } catch (err) {
      console.error('Lip sync failed', err);
      setLipInfo(null);
      showToast('Could not read that audio file. Try MP3, WAV or M4A.', 'error');
    } finally {
      setAudioBusy(false);
    }
  };

  const handleAudioUpload = (file: File) => {
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|ogg|aac|flac|webm)$/i.test(file.name)) {
      showToast('Choose an audio file such as MP3, WAV or M4A.', 'error');
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      showToast('Keep audio clips under 3.5 MB so they fit in browser storage. Try a shorter clip.', 'error');
      return;
    }
    void runLipSync(file, file.name);
  };

  const removeAudio = () => {
    pausePlayback();
    setProject((p) => ({ ...p, audio: undefined, updatedAt: Date.now() }));
    setLipInfo(null);
    showToast('Audio removed. Lip sync keys stay on the timeline.');
  };

  /* ------------------------------ Cast actions ----------------------------- */

  const applyActor = (actor: Actor) => {
    pausePlayback();
    setProject((p) => {
      const oldBase = defaultPose(p.actor);
      const newBase = defaultPose(actor);
      const ratio = newBase.scale / oldBase.scale;
      const poseKeys = p.tracks.pose.map((k) => ({
        ...k,
        value: { ...k.value, scale: Math.round(k.value.scale * ratio * 1000) / 1000 },
      }));
      return { ...p, actor: { ...actor }, tracks: { ...p.tracks, pose: poseKeys }, updatedAt: Date.now() };
    });
    showToast(`${actor.name} is now in this scene.`, 'success');
  };

  const openNewActor = () => {
    if (!canCreateActor) {
      showToast(`Free plan holds ${FREE_ACTOR_LIMIT} custom actors (${customActors.length}/${FREE_ACTOR_LIMIT}). Delete one or preview Pro from the pricing page.`, 'error');
      return;
    }
    setBuilder({ initial: null });
  };

  const openEditActor = (actor: Actor) => {
    if (actor.builtin) {
      if (!canCreateActor) {
        showToast(`Free plan holds ${FREE_ACTOR_LIMIT} custom actors (${customActors.length}/${FREE_ACTOR_LIMIT}). Delete one or preview Pro.`, 'error');
        return;
      }
      setBuilder({ initial: { ...actor, id: uid('actor'), name: `${actor.name} copy`, builtin: undefined, createdAt: Date.now() } });
    } else {
      setBuilder({ initial: { ...actor } });
    }
  };

  const handleSaveActor = (actor: Actor, useInStudio: boolean) => {
    const saved: Actor = { ...actor, builtin: false };
    const existing = actorsRef.current.some((a) => a.id === saved.id && !a.builtin);
    const count = actorsRef.current.filter((a) => !a.builtin).length;
    if (!existing && profile.plan !== 'pro' && count >= FREE_ACTOR_LIMIT) {
      showToast(`Free plan holds ${FREE_ACTOR_LIMIT} custom actors. Delete one or preview Pro from the pricing page.`, 'error');
      return;
    }
    const next = existing ? actorsRef.current.map((a) => (a.id === saved.id ? saved : a)) : [...actorsRef.current, saved];
    try {
      saveCustomActors(next);
    } catch {
      showToast('Browser storage is full; the actor could not be saved to the library.', 'error');
      return;
    }
    actorsRef.current = next;
    setActors(next);
    setBuilder(null);
    if (useInStudio) applyActor(saved);
    showToast(useInStudio ? `${saved.name} saved and placed in this scene.` : `${saved.name} saved to your cast library.`, 'success');
  };

  const deleteActor = (actor: Actor) => {
    if (actor.builtin) return;
    if (!window.confirm(`Delete ${actor.name} from your cast library? Scenes that already use this actor keep their copy.`)) return;
    const next = actorsRef.current.filter((a) => a.id !== actor.id);
    try {
      saveCustomActors(next);
    } catch {
      showToast('Could not update the actor library.', 'error');
      return;
    }
    actorsRef.current = next;
    setActors(next);
    showToast(`${actor.name} removed from your library.`);
  };

  /* ------------------------------ Scene actions ---------------------------- */

  const openProject = (id: string) => {
    if (id === projectRef.current.id) return;
    saveNow(projectRef.current);
    const target = projectsRef.current.find((p) => p.id === id);
    if (!target) return;
    resetEditingState();
    saveCurrentProjectId(id);
    setProject(target);
    setLipInfo(null);
    setLeftTab('scenes');
    setSaveState('saved');
    showToast(`Opened “${target.name}”.`);
  };

  const createNewScene = () => {
    if (!canCreateScene) {
      showToast(`Free plan holds up to ${FREE_SCENE_LIMIT} scenes. Preview Pro on the pricing page for unlimited scenes.`, 'error');
      return;
    }
    if (!saveNow(projectRef.current)) return;
    const newProject = createBlankProject(projectRef.current.actor, projectsRef.current.length + 1);
    const next = [...projectsRef.current, newProject];
    try {
      saveProjects(next);
      saveCurrentProjectId(newProject.id);
    } catch {
      showToast('Browser storage is full. Remove a large image or audio clip first.', 'error');
      return;
    }
    projectsRef.current = next;
    setProjects(next);
    resetEditingState();
    setProject(newProject);
    setSaveState('saved');
    setSavedAt(Date.now());
    setLeftTab('scenes');
    setLipInfo(null);
    showToast('New scene created. Rename it in the top bar.', 'success');
  };

  const deleteProject = (id: string) => {
    if (projectsRef.current.length <= 1) {
      showToast('Keep at least one scene in your library.', 'error');
      return;
    }
    const target = projectsRef.current.find((p) => p.id === id);
    if (!target) return;
    if (!window.confirm(`Delete the scene “${target.name}”? This cannot be undone.`)) return;
    const isCurrent = id === projectRef.current.id;
    if (isCurrent) saveNow(projectRef.current);
    const next = projectsRef.current.filter((p) => p.id !== id);
    if (!next.length) return;
    try {
      saveProjects(next);
    } catch {
      showToast('Browser storage is full. The scene could not be deleted.', 'error');
      return;
    }
    projectsRef.current = next;
    setProjects(next);
    if (isCurrent) {
      const nextProject = next[0];
      resetEditingState();
      saveCurrentProjectId(nextProject.id);
      setProject(nextProject);
    }
    setLipInfo(null);
    showToast('Scene deleted.');
  };

  /* ----------------------------- Keyboard shortcuts ------------------------ */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (builder || exportOpen) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      if (e.code === 'Space') {
        if (tag === 'BUTTON') return;
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedKey) {
          e.preventDefault();
          handleDeleteKey();
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (!selectedKey && tag === 'BUTTON') return;
        e.preventDefault();
        const step = (e.key === 'ArrowLeft' ? -1 : 1) / projectRef.current.fps;
        if (isPlayingRef.current) pausePlayback();
        seekTo(currentTimeRef.current + step);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [builder, exportOpen, selectedKey, togglePlay, handleDeleteKey, pausePlayback, seekTo]);

  /* --------------------------------- Render -------------------------------- */

  const bodyLabel = BODY_OPTIONS.find((b) => b.id === project.actor.body)?.label ?? project.actor.body;
  const outfitLabel = OUTFIT_OPTIONS.find((o) => o.id === project.actor.outfit)?.label ?? project.actor.outfit;
  const pose = scene.pose;
  const saveText = saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Not saved — storage full' : 'Saved on this device';
  const totalFrames = Math.round(project.duration * project.fps);

  return (
    <div className="studio-shell">
      <header className="studio-top">
        <div className="studio-top-left">
          <button type="button" className="brand-btn" onClick={onGoHome} title="Back to the Toonova home page" aria-label="Toonova home">
            <Logo size={34} />
          </button>
          <span className="top-divider" />
          <input
            className="project-name-input"
            value={project.name}
            maxLength={48}
            aria-label="Scene name"
            title="Rename this scene"
            onChange={(e) => setProject((p) => ({ ...p, name: e.target.value, updatedAt: Date.now() }))}
            onBlur={() => setProject((p) => (p.name.trim() ? p : { ...p, name: 'Untitled scene' }))}
          />
          <span className={`save-state is-${saveState}`} title={`Last saved ${new Date(savedAt).toLocaleTimeString()}`}>
            {saveState === 'saving' ? <Loader2 size={13} className="spin" /> : saveState === 'error' ? <AlertTriangle size={13} /> : <Check size={13} />}
            {saveText}
          </span>
        </div>
        <div className="studio-top-right">
          <button type="button" className={`plan-pill is-${profile.plan}`} onClick={onGoPricing} title="Open the pricing section">
            {profile.plan === 'pro' ? <Crown size={13} /> : <Sparkles size={13} />}
            {profile.plan === 'pro' ? 'Pro preview' : 'Free plan'}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-export"
            onClick={() => {
              pausePlayback();
              setExportOpen(true);
            }}
          >
            <Download size={16} /> Export
          </button>
        </div>
      </header>

      <div className="studio-grid">
        {/* ------------------------------ Left panel ------------------------------ */}
        <aside className="left-panel" aria-label="Library">
          <div className="panel-tabs" role="tablist" aria-label="Library sections">
            <button type="button" role="tab" aria-selected={leftTab === 'scenes'} className={`panel-tab ${leftTab === 'scenes' ? 'is-active' : ''}`} onClick={() => setLeftTab('scenes')} title="Scenes">
              <Clapperboard size={16} /><span>Scenes</span>
            </button>
            <button type="button" role="tab" aria-selected={leftTab === 'actors'} className={`panel-tab ${leftTab === 'actors' ? 'is-active' : ''}`} onClick={() => setLeftTab('actors')} title="Actors">
              <Users size={16} /><span>Actors</span>
            </button>
            <button type="button" role="tab" aria-selected={leftTab === 'assets'} className={`panel-tab ${leftTab === 'assets' ? 'is-active' : ''}`} onClick={() => setLeftTab('assets')} title="Images and props">
              <ImageIcon size={16} /><span>Assets</span>
            </button>
          </div>

          <div className="panel-body">
            {leftTab === 'scenes' && (
              <div className="panel-pane">
                <div className="panel-pane-head">
                  <div>
                    <h2>Your scenes</h2>
                    <p>Autosaved in this browser.</p>
                  </div>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={createNewScene} disabled={!canCreateScene} title={canCreateScene ? 'Create a new scene' : 'Free plan holds 3 scenes'}>
                    <Plus size={14} /> New
                  </button>
                </div>
                {!canCreateScene && <p className="panel-limit">Free plan: {projects.length}/{FREE_SCENE_LIMIT} scenes. Preview Pro for unlimited scenes.</p>}
                <div className="scene-list">
                  {projects.map((p) => {
                    const active = p.id === project.id;
                    return (
                      <div key={p.id} className={`scene-item ${active ? 'is-active' : ''}`}>
                        <button type="button" className="scene-open" onClick={() => openProject(p.id)} aria-current={active ? 'true' : undefined} title={active ? 'This scene is open' : `Open ${p.name}`}>
                          <span className="scene-thumb"><ActorAvatar actor={p.actor} size={34} /></span>
                          <span className="scene-info">
                            <strong>{p.name || 'Untitled scene'}</strong>
                            <small>{formatSeconds(p.duration)} · {p.fps} fps · {p.actor.name}</small>
                          </span>
                          {active && <span className="scene-open-tag">Open</span>}
                        </button>
                        <button type="button" className="icon-btn icon-btn-sm scene-delete" onClick={() => deleteProject(p.id)} disabled={projects.length <= 1} aria-label={`Delete scene ${p.name}`} title={projects.length <= 1 ? 'Keep at least one scene' : 'Delete scene'}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <p className="panel-note">Rename a scene in the bar at the top. Its actor, keyframes, images and audio are stored on this device.</p>
              </div>
            )}

            {leftTab === 'actors' && (
              <div className="panel-pane">
                <div className="panel-pane-head">
                  <div>
                    <h2>Cast library</h2>
                    <p>{actors.length} studio actors · {world.residents.length} village residents</p>
                  </div>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={openNewActor} aria-label="Create a new actor" title={canCreateActor ? 'Open the actor builder' : 'Free plan holds 3 custom actors'}>
                    <UserPlus size={14} /> New
                  </button>
                </div>
                <input
                  type="search"
                  className="actor-search"
                  value={actorFilter}
                  onChange={(e) => setActorFilter(e.target.value)}
                  placeholder="Search village cast by name…"
                  aria-label="Search cast by name"
                />
                <div className="actor-list">
                  {filteredActors.map((a) => {
                    const current = project.actor.id === a.id;
                    return (
                      <div key={a.id} className={`actor-item ${current ? 'is-current' : ''}`}>
                        <span className="actor-item-avatar"><ActorAvatar actor={a} size={50} /></span>
                        <div className="actor-item-info">
                          <strong>{a.name}</strong>
                          <small>{a.villageLook ? 'Village resident' : a.builtin ? 'Built-in' : 'Custom'} · {OUTFIT_OPTIONS.find((o) => o.id === a.outfit)?.label ?? a.outfit}</small>
                          <div className="actor-item-actions">
                            {current ? (
                              <span className="in-scene-tag"><Check size={11} /> In scene</span>
                            ) : (
                              <button type="button" className="btn btn-xs btn-secondary" onClick={() => applyActor(a)}>Use actor</button>
                            )}
                            <button type="button" className="icon-btn icon-btn-sm" onClick={() => openEditActor(a)} aria-label={a.builtin ? `Duplicate and edit ${a.name}` : `Edit ${a.name}`} title={a.builtin ? 'Duplicate and edit this built-in actor' : 'Edit actor'}>
                              {a.builtin ? <Copy size={13} /> : <Pencil size={13} />}
                            </button>
                            {!a.builtin && (
                              <button type="button" className="icon-btn icon-btn-sm" onClick={() => deleteActor(a)} aria-label={`Delete ${a.name} from library`} title="Delete actor from library">
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {!filteredActors.length && <p className="panel-note">No cast member matches “{actorFilter}”.</p>}
                <p className="panel-note">100 permanent village residents plus the studio actors. Each resident keeps its name, look and voice id. “Use actor” replaces the cast member in the open scene and keeps the animation.</p>
              </div>
            )}

            {leftTab === 'assets' && (
              <div className="panel-pane">
                <div className="panel-pane-head">
                  <div>
                    <h2>Assets</h2>
                    <p>PNG, SVG, JPG or WebP · up to 2 MB</p>
                  </div>
                </div>
                <button type="button" className="btn btn-secondary btn-full" onClick={() => assetInputRef.current?.click()}>
                  <Upload size={15} /> Import image
                </button>
                {project.layers.length === 0 ? (
                  <div className="panel-empty">
                    <span className="panel-empty-icon"><ImageIcon size={22} /></span>
                    <strong>No images yet</strong>
                    <p>Add a backdrop, prop or logo. Images land on the stage as movable layers.</p>
                  </div>
                ) : (
                  <div className="asset-list">
                    {project.layers.map((layer) => (
                      <div key={layer.id} className={`asset-item ${selection.propId === layer.id ? 'is-active' : ''}`}>
                        <button type="button" className="asset-main" onClick={() => setSelection({ actor: false, propId: layer.id })} title="Select this layer">
                          <img src={layer.src} alt="" />
                          <span>
                            <strong>{layer.name}</strong>
                            <small>{layer.type === 'front' ? 'In front of actor' : 'Behind actor'}</small>
                          </span>
                        </button>
                        <button type="button" className="mini-toggle" onClick={() => updateLayer(layer.id, { type: layer.type === 'front' ? 'back' : 'front' })} title={layer.type === 'front' ? 'Send behind the actor' : 'Bring in front of the actor'}>
                          {layer.type === 'front' ? 'Front' : 'Behind'}
                        </button>
                        <button type="button" className="icon-btn icon-btn-sm" onClick={() => deleteLayer(layer.id)} aria-label={`Delete layer ${layer.name}`} title="Delete layer">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <p className="panel-note">Select a layer to move, resize, rotate or fade it in the controls on the right. Use “Fill stage behind actor” for a custom backdrop.</p>
              </div>
            )}
          </div>
        </aside>

        {/* --------------------------------- Stage -------------------------------- */}
        <Stage
          project={project}
          currentTime={currentTime}
          isPlaying={isPlaying}
          onionSkin={onionSkin}
          loop={loop}
          selected={selection}
          onTogglePlay={togglePlay}
          onRestart={restartPlayback}
          onToggleOnion={() => setOnionSkin((v) => !v)}
          onLoopChange={setLoop}
          onSelect={setSelection}
          onActorPose={handleStagePose}
          onMoveProp={handleMoveProp}
        />

        {/* ------------------------------- Inspector ------------------------------ */}
        <aside className="inspector" aria-label="Character and scene controls">
          <div className="inspector-scroll">
            {selectedLayer && (
              <InspectorSection title="Layer" icon={<Layers size={15} />} aside={<span className="badge-soft">Imported image</span>}>
                <div className="layer-preview">
                  <img src={selectedLayer.src} alt="" />
                  <div>
                    <strong>{selectedLayer.name}</strong>
                    <span>{selectedLayer.width} × {selectedLayer.height}px</span>
                  </div>
                </div>
                <div className="seg-toggle two" role="group" aria-label="Layer stacking">
                  <button type="button" className={selectedLayer.type === 'front' ? 'is-active' : ''} onClick={() => updateLayer(selectedLayer.id, { type: 'front' })} aria-pressed={selectedLayer.type === 'front'}>In front</button>
                  <button type="button" className={selectedLayer.type === 'back' ? 'is-active' : ''} onClick={() => updateLayer(selectedLayer.id, { type: 'back' })} aria-pressed={selectedLayer.type === 'back'}>Behind actor</button>
                </div>
                <div className="range-stack">
                  <RangeField label="X" value={Math.round(selectedLayer.x)} min={0} max={1280} step={1} onChange={(v) => updateLayer(selectedLayer.id, { x: v })} />
                  <RangeField label="Y" value={Math.round(selectedLayer.y)} min={0} max={720} step={1} onChange={(v) => updateLayer(selectedLayer.id, { y: v })} />
                  <RangeField label="Width" value={Math.round(selectedLayer.width)} min={40} max={1600} step={2} onChange={(v) => updateLayer(selectedLayer.id, { width: v })} />
                  <RangeField label="Height" value={Math.round(selectedLayer.height)} min={40} max={1200} step={2} onChange={(v) => updateLayer(selectedLayer.id, { height: v })} />
                  <RangeField label="Rotation" value={Math.round(selectedLayer.rotation)} min={-180} max={180} step={1} onChange={(v) => updateLayer(selectedLayer.id, { rotation: v })} format={(v) => `${Math.round(v)}°`} />
                  <RangeField label="Opacity" value={Math.round(selectedLayer.opacity * 100)} min={5} max={100} step={1} onChange={(v) => updateLayer(selectedLayer.id, { opacity: v / 100 })} format={(v) => `${Math.round(v)}%`} />
                </div>
                <div className="insp-btn-row">
                  <button type="button" className="btn btn-xs btn-secondary" onClick={() => updateLayer(selectedLayer.id, { type: 'back', x: 640, y: 360, width: 1280, height: 720, rotation: 0, opacity: 1 })} title="Use this image as a full-stage backdrop">Fill stage behind actor</button>
                  <button type="button" className="btn btn-xs btn-ghost" onClick={() => updateLayer(selectedLayer.id, { x: 640, y: 360 })}>Center</button>
                  <button type="button" className="btn btn-xs btn-ghost btn-danger" onClick={() => deleteLayer(selectedLayer.id)}><Trash2 size={13} /> Remove</button>
                </div>
              </InspectorSection>
            )}

            <InspectorSection
              title="In this scene"
              icon={<Smile size={15} />}
              aside={<button type="button" className="link-btn" onClick={() => setLeftTab('actors')}>Change cast</button>}
            >
              <div className="character-row">
                <span className="character-avatar"><ActorAvatar actor={project.actor} size={46} look={{ expression: scene.expression, jaw: scene.jaw, mouth: scene.mouth }} /></span>
                <div>
                  <strong>{project.actor.name}</strong>
                  <span>{bodyLabel} build · {outfitLabel}</span>
                </div>
              </div>
            </InspectorSection>

            <InspectorSection
              title="Body &amp; head"
              icon={<Sparkles size={15} />}
              aside={<button type="button" className="link-btn" onClick={() => editTrack('pose', defaultPose(project.actor))}>Reset pose</button>}
            >
              <div className="range-stack">
                <RangeField label="Horizontal" value={Math.round(pose.x)} min={200} max={1080} step={1} onChange={(v) => editTrack('pose', { ...pose, x: v })} />
                <RangeField label="Vertical" value={Math.round(pose.y)} min={350} max={712} step={1} onChange={(v) => editTrack('pose', { ...pose, y: v })} />
                <RangeField label="Size" value={pose.scale} min={0.5} max={1.8} step={0.01} onChange={(v) => editTrack('pose', { ...pose, scale: v })} format={(v) => `${Math.round(v * 100)}%`} />
                <RangeField label="Body tilt" value={pose.rotation} min={-25} max={25} step={0.5} onChange={(v) => editTrack('pose', { ...pose, rotation: v })} format={(v) => `${v.toFixed(1)}°`} />
                <RangeField label="Head tilt" value={pose.headTilt} min={-25} max={25} step={0.5} onChange={(v) => editTrack('pose', { ...pose, headTilt: v })} format={(v) => `${v.toFixed(1)}°`} />
              </div>
              <p className="insp-note">Changes write a key on the Body &amp; head track at the playhead.</p>
            </InspectorSection>

            <InspectorSection title="Expressions" icon={<Smile size={15} />} aside={<span className="badge-soft">Keys at playhead</span>}>
              <div className="expr-grid">
                {EXPRESSION_OPTIONS.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className={`expr-btn ${scene.expression === o.id ? 'is-active' : ''}`}
                    onClick={() => editTrack('expression', o.id)}
                    aria-pressed={scene.expression === o.id}
                    title={`Set expression to ${o.label}`}
                  >
                    <ExpressionGlyph id={o.id} />
                    <span>{o.label}</span>
                  </button>
                ))}
              </div>
              <p className="insp-note">Pick a mood to add or update an expression key at the playhead.</p>
            </InspectorSection>

            <InspectorSection title="Mouth &amp; jaw" icon={<Mic size={15} />} aside={<span className="badge-soft">{Math.round(scene.jaw * 100)}% jaw</span>}>
              <div className="mouth-grid">
                {MOUTH_SHAPES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`mouth-btn ${scene.mouth === m.id ? 'is-active' : ''}`}
                    onClick={() => editTrack('mouth', m.id)}
                    aria-pressed={scene.mouth === m.id}
                    aria-label={`Mouth shape ${m.label}`}
                    title={m.label}
                  >
                    <MouthGlyph shape={m.id} />
                    <span>{m.id === 'closed' ? 'Closed' : m.id}</span>
                  </button>
                ))}
              </div>
              <label className="range-field">
                <span className="range-label">Jaw open</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(scene.jaw * 100)}
                  onChange={(e) => editTrack('jaw', Number(e.target.value) / 100)}
                  aria-label="Jaw opening"
                />
                <b>{Math.round(scene.jaw * 100)}%</b>
              </label>
              <p className="insp-note">Mouth shapes and jaw changes become keys at the playhead. The jaw can also open the mouth by itself.</p>
            </InspectorSection>

            <InspectorSection title="Lip sync" icon={<Wand2 size={15} />}>
              <div className="lipsync-row">
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => audioInputRef.current?.click()} disabled={audioBusy}>
                  <Upload size={14} /> {project.audio ? 'Replace audio' : 'Upload audio'}
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => void runLipSync(createDemoVoiceWav(), 'Toonova demo voice.wav')} disabled={audioBusy} title="Generate a short original toon voice and lip sync it">
                  <Wand2 size={14} /> Demo voice
                </button>
              </div>
              {project.audio && (
                <div className="audio-chip">
                  <Music2 size={14} />
                  <span className="audio-chip-name" title={project.audio.name}>{project.audio.name}</span>
                  <span>{project.audio.duration.toFixed(1)}s</span>
                  <button type="button" className="icon-btn icon-btn-xs" onClick={removeAudio} aria-label="Remove audio clip" title="Remove audio (keys stay)"><X size={12} /></button>
                </div>
              )}
              {audioBusy && <p className="insp-note is-working"><Loader2 size={13} className="spin" /> {lipInfo ?? 'Analysing audio…'}</p>}
              {!audioBusy && lipInfo && <p className="insp-note is-success">{lipInfo}</p>}
              <p className="insp-note">We measure loudness and tone in your browser, then write jaw and mouth keys. The clip plays with the scene and goes into MP4 and WebM exports. MP3, WAV or M4A up to 3.5 MB.</p>
            </InspectorSection>

            <InspectorSection title="Village background" icon={<ImageIcon size={15} />} aside={<span className="badge-soft">15 locations</span>}>
              <div className="bg-loc-grid" role="group" aria-label="Village locations">
                {VILLAGE_LOCATIONS.map((l) => {
                  const active = scene.background.preset === 'village' && scene.background.locationId === l.id;
                  return (
                    <button
                      key={l.id}
                      type="button"
                      className={`bg-loc ${active ? 'is-active' : ''}`}
                      onClick={() => editTrack('background', villageBackground(l.id))}
                      aria-pressed={active}
                      title={`${l.nameBn} · ${l.name}`}
                    >
                      <LocationThumb id={l.id} width={160} height={90} />
                      <span>{l.nameBn}</span>
                      <small>{l.name}</small>
                    </button>
                  );
                })}
              </div>
              <p className="insp-note">Pick a village location to place a background key at the playhead. The scene opens on a village location by default.</p>
              <div className="bg-grid">
                {BG_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`bg-preset ${scene.background.preset === p.id ? 'is-active' : ''}`}
                    onClick={() => editTrack('background', backgroundPreset(p.id))}
                    aria-pressed={scene.background.preset === p.id}
                    title={p.label}
                  >
                    <span className="bg-preset-art" style={{ background: p.swatch }} />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
              {scene.background.preset !== 'village' && (
                <div className="bg-color-row">
                  <label>
                    <span>Top tint</span>
                    <input type="color" value={scene.background.color1} onChange={(e) => editTrack('background', { ...scene.background, color1: e.target.value })} aria-label="Background top tint" />
                  </label>
                  <label>
                    <span>Bottom tint</span>
                    <input type="color" value={scene.background.color2} onChange={(e) => editTrack('background', { ...scene.background, color2: e.target.value })} aria-label="Background bottom tint" />
                  </label>
                  <button type="button" className="btn btn-xs btn-ghost" onClick={() => editTrack('background', backgroundPreset(scene.background.preset))}>Reset tint</button>
                </div>
              )}
              <p className="insp-note">Plain colour backdrops are still available below. Use the Assets tab for your own images.</p>
            </InspectorSection>
          </div>
        </aside>

        {/* -------------------------------- Timeline ------------------------------- */}
        <Timeline
          project={project}
          currentTime={currentTime}
          isPlaying={isPlaying}
          selectedKey={selectedKey}
          selectedTrack={selectedTrack}
          zoom={tlZoom}
          onZoomChange={setTlZoom}
          onSelectTrack={setSelectedTrack}
          onSelectKey={setSelectedKey}
          onSeek={seekTo}
          onTogglePlay={togglePlay}
          onRestart={restartPlayback}
          onAddKey={handleAddKey}
          onDeleteKey={handleDeleteKey}
          onMoveKey={handleMoveKey}
          onFpsChange={handleFpsChange}
          onDurationChange={handleDurationChange}
        />
      </div>

      {builder && (
        <ActorBuilder
          initial={builder.initial}
          canCreate={canCreateActor}
          onClose={() => setBuilder(null)}
          onSave={handleSaveActor}
        />
      )}
      {exportOpen && <ExportDialog project={project} plan={profile.plan} onClose={() => setExportOpen(false)} />}

      {toast && (
        <div className={`toast is-${toast.tone ?? 'info'}`} role={toast.tone === 'error' ? 'alert' : 'status'}>
          {toast.tone === 'error' ? <AlertTriangle size={16} /> : toast.tone === 'success' ? <Check size={16} /> : <Sparkles size={16} />}
          <span>{toast.text}</span>
          <button type="button" className="toast-close" onClick={() => setToast(null)} aria-label="Dismiss message"><X size={13} /></button>
        </div>
      )}

      <audio ref={audioRef} src={project.audio?.dataUrl} preload="auto" className="visually-hidden-audio" />
      <input
        ref={assetInputRef}
        type="file"
        accept="image/png,image/svg+xml,image/jpeg,image/webp"
        multiple
        className="visually-hidden-input"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          void handleAssetFiles(files);
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
        className="visually-hidden-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) handleAudioUpload(file);
        }}
      />
      <span className="visually-hidden" aria-live="polite">{`Timeline has ${totalFrames} frames.`}</span>
    </div>
  );
}
