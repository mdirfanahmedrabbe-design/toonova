import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  Bot,
  Check,
  Clapperboard,
  Copy,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Users,
  Video,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { PlanScene, Resident } from '../../lib/world/types';
import { loadCurrentProjectId, setActiveProjectId, useProjects, useWorld } from '../../lib/world/store';
import { VILLAGE_LOCATIONS } from '../../lib/villageStyle';
import {
  TRACK_INFO,
  TRACK_ORDER,
  addClip,
  buildAutoEditTimeline,
  canMoveToTrack,
  defaultFilter,
  defaultTextStyle,
  duplicateClip,
  loadTimeline,
  moveClip,
  removeClip,
  saveTimeline,
  splitClip,
  trimClip,
  uidT,
  updateClip,
  type ClipFilter,
  type TextStyle,
  type TimelineClip,
  type TimelineDoc,
  type TrackKind,
  type TransitionKind,
  type ZoomKey,
} from '../../lib/video/timeline';
import { TimelinePreview } from '../../components/editor/TimelinePreview';
import { TimelineExportBar } from '../../components/editor/TimelineExportBar';
import { formatClock, useTimelinePlayer } from '../../components/editor/useTimelinePlayer';
import { primeVoicesForPlan, speakBrowserLine, voiceLabel } from '../../lib/video/voice';

function blankTimeline(projectId: string, projectName: string): TimelineDoc {
  const now = Date.now();
  return {
    id: uidT('timeline'),
    name: `${projectName || 'Project'} — timeline`,
    projectId,
    createdAt: now,
    updatedAt: now,
    fps: 24,
    width: 1280,
    height: 720,
    duration: 8,
    clips: [],
    background: '#0E0B16',
    source: 'manual',
    notes: ['Empty timeline. Add scene clips from the saved plan, or add text, image, music and SFX clips.'],
  };
}

function sceneClipFromPlan(scene: PlanScene, start: number): TimelineClip {
  const transition: TransitionKind = scene.index === 1 ? 'cut' : scene.index % 2 === 0 ? 'fade' : 'cut';
  return {
    id: uidT('scene'),
    track: 'video',
    kind: 'scene',
    name: `Scene ${scene.index}: ${scene.title}`,
    start,
    duration: Math.max(0.5, scene.duration),
    inPoint: 0,
    scene,
    opacity: 1,
    volume: 1,
    fadeIn: transition === 'fade' ? 0.3 : 0,
    fadeOut: transition === 'fade' ? 0.3 : 0,
    transition,
    filter: defaultFilter(),
    zoom: [
      { t: 0, scale: 1.04, x: 0, y: 0 },
      { t: Math.max(0.5, scene.duration), scale: 1.09, x: 10, y: -4 },
    ],
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(file);
  });
}

function probeAudioDuration(dataUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const a = new Audio();
    let done = false;
    const finish = (d: number) => { if (!done) { done = true; resolve(d); } };
    a.preload = 'metadata';
    a.onloadedmetadata = () => finish(Number.isFinite(a.duration) ? a.duration : 10);
    a.onerror = () => finish(10);
    window.setTimeout(() => finish(10), 2500);
    a.src = dataUrl;
  });
}

/* ----------------------------- Small form controls --------------------------- */

function Num({ label, value, min, max, step = 0.1, onChange, disabled }: { label: string; value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <label className="ed-field">
      <span>{label}</span>
      <input type="number" value={Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0} min={min} max={max} step={step} disabled={disabled} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(n); }} />
    </label>
  );
}

function Range({ label, value, min, max, step = 0.01, onChange, fmt }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <label className="ed-range">
      <span>{label} <b>{fmt ? fmt(value) : value.toFixed(2)}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/* -------------------------------- Inspector --------------------------------- */

function ClipInspector({
  doc,
  clip,
  time,
  residents,
  onDoc,
  onSelect,
}: {
  doc: TimelineDoc;
  clip: TimelineClip;
  time: number;
  residents: Map<string, Resident>;
  onDoc: (next: TimelineDoc) => void;
  onSelect: (id: string | null) => void;
}) {
  const patch = (p: Partial<TimelineClip>) => onDoc(updateClip(doc, clip.id, p));
  const visual = clip.kind === 'scene' || clip.kind === 'image' || clip.kind === 'video';
  const style = clip.textStyle || defaultTextStyle();
  const filter: ClipFilter = clip.filter || defaultFilter();
  const setFilter = (p: Partial<ClipFilter>) => patch({ filter: { ...filter, ...p } });
  const patchStyle = (p: Partial<TextStyle>) => patch({ textStyle: { ...style, ...p } });
  const resident = clip.residentId ? residents.get(clip.residentId) : undefined;
  const zoomKeys: ZoomKey[] = clip.zoom || [];
  const resize = splitClip(doc, clip.id, time);

  const addZoomKey = () => {
    const t = Math.max(0, Math.min(clip.duration, time - clip.start));
    const base = zoomKeys.length ? [...zoomKeys].sort((a, b) => a.t - b.t)[zoomKeys.length - 1] : { t: 0, scale: 1, x: 0, y: 0 };
    const next = [...zoomKeys.filter((k) => Math.abs(k.t - t) > 0.04), { t, scale: base.scale, x: base.x, y: base.y }].sort((a, b) => a.t - b.t);
    patch({ zoom: next });
  };
  const updateZoomKey = (idx: number, p: Partial<ZoomKey>) => {
    const sorted = [...zoomKeys].sort((a, b) => a.t - b.t).map((k, i) => (i === idx ? { ...k, ...p } : k));
    patch({ zoom: sorted.sort((a, b) => a.t - b.t) });
  };
  const removeZoomKey = (idx: number) => {
    const sorted = [...zoomKeys].sort((a, b) => a.t - b.t).filter((_, i) => i !== idx);
    patch({ zoom: sorted });
  };

  const splitHere = () => {
    if (resize.newId) {
      onDoc(resize.doc);
      onSelect(resize.newId);
    }
  };
  const dup = () => {
    const r = duplicateClip(doc, clip.id);
    if (r.newId) { onDoc(r.doc); onSelect(r.newId); }
  };
  const del = () => {
    onDoc(removeClip(doc, clip.id));
    onSelect(null);
  };

  return (
    <aside className="mod-card ed-inspector" aria-label="Clip inspector">
      <div className="ed-insp-head">
        <span className="eyebrow"><Clapperboard size={12} /> Inspector</span>
        <h3>{clip.name}</h3>
      </div>
      <label className="ed-field"><span>Clip name</span><input value={clip.name} onChange={(e) => patch({ name: e.target.value })} /></label>
      <div className="ed-field-row">
        <label className="ed-field"><span>Track</span>
          <select value={clip.track} onChange={(e) => patch({ track: e.target.value as TrackKind })}>
            {TRACK_ORDER.filter((t) => canMoveToTrack(clip, t) || t === clip.track).map((t) => <option key={t} value={t}>{TRACK_INFO[t].label}</option>)}
          </select>
        </label>
        {clip.kind !== 'text' && (
          <label className="ed-field"><span>Transition in</span>
            <select value={clip.transition} onChange={(e) => patch({ transition: e.target.value as TransitionKind })}>
              <option value="cut">Cut</option><option value="fade">Fade</option><option value="slide">Slide</option>
            </select>
          </label>
        )}
      </div>
      <div className="ed-field-row">
        <Num label="Start (s)" value={clip.start} min={0} step={0.05} onChange={(v) => onDoc(moveClip(doc, clip.id, v))} />
        <Num label="End (s)" value={clip.start + clip.duration} min={clip.start + 0.2} step={0.05} onChange={(v) => onDoc(trimClip(doc, clip.id, 'end', v))} />
      </div>
      <div className="ed-field-row">
        <Num label="Length (s)" value={clip.duration} min={0.2} step={0.05} onChange={(v) => onDoc(trimClip(doc, clip.id, 'end', clip.start + v))} />
        <Num label="Source in (s)" value={clip.inPoint} min={0} max={clip.kind === 'scene' && clip.scene ? clip.scene.duration : undefined} step={0.05} onChange={(v) => patch({ inPoint: Math.max(0, v) })} disabled={clip.kind === 'text' || clip.track === 'voice' || clip.track === 'sfx' || clip.track === 'music'} />
      </div>
      <div className="ed-field-row">
        <Num label="Fade in (s)" value={clip.fadeIn} min={0} max={clip.duration / 2} step={0.05} onChange={(v) => patch({ fadeIn: Math.max(0, Math.min(v, clip.duration / 2)) })} />
        <Num label="Fade out (s)" value={clip.fadeOut} min={0} max={clip.duration / 2} step={0.05} onChange={(v) => patch({ fadeOut: Math.max(0, Math.min(v, clip.duration / 2)) })} />
      </div>

      {clip.track !== 'text' && clip.track !== 'overlay' && clip.track !== 'voice' && clip.track !== 'music' && clip.track !== 'sfx' && (
        <Range label="Opacity" value={clip.opacity} min={0} max={1} onChange={(v) => patch({ opacity: v })} />
      )}

      {(clip.kind === 'audio') && (
        <>
          <Range label="Volume" value={clip.volume} min={0} max={1.5} onChange={(v) => patch({ volume: v })} fmt={(v) => `${Math.round(v * 100)}%`} />
          {clip.sfxId && !clip.src && (
            <label className="ed-field"><span>Sound</span>
              <select value={clip.sfxId} onChange={(e) => patch({ sfxId: e.target.value })}>
                {['flute-bed', 'birds', 'chime', 'whoosh', 'splash', 'thump', 'bell'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          )}
          {clip.src && <p className="mod-fine">Uploaded audio clip · {clip.mime || 'audio'}</p>}
        </>
      )}

      {clip.track === 'overlay' && clip.kind !== 'text' && (
        <>
          <h4 className="ed-sub">Picture-in-picture placement</h4>
          <div className="ed-field-row">
            <Num label="X (0–1)" value={clip.x ?? 0.5} min={0} max={1} step={0.01} onChange={(v) => patch({ x: v })} />
            <Num label="Y (0–1)" value={clip.y ?? 0.3} min={0} max={1} step={0.01} onChange={(v) => patch({ y: v })} />
          </div>
          <div className="ed-field-row">
            <Num label="Scale" value={clip.scale ?? 1} min={0.2} max={3} step={0.05} onChange={(v) => patch({ scale: v })} />
            <Num label="Rotation°" value={clip.rotation ?? 0} min={-180} max={180} step={1} onChange={(v) => patch({ rotation: v })} />
          </div>
        </>
      )}

      {visual && (
        <>
          <h4 className="ed-sub">Colour filter</h4>
          <Range label="Brightness" value={filter.brightness} min={0.5} max={1.6} onChange={(v) => setFilter({ brightness: v })} />
          <Range label="Contrast" value={filter.contrast} min={0.5} max={1.6} onChange={(v) => setFilter({ contrast: v })} />
          <Range label="Saturation" value={filter.saturation} min={0} max={2} onChange={(v) => setFilter({ saturation: v })} />
          <div className="ed-field-row">
            <label className="ed-field"><span>Tint colour</span><input type="color" value={filter.tint} onChange={(e) => setFilter({ tint: e.target.value })} /></label>
            <Num label="Tint amount" value={filter.tintAmount} min={0} max={0.4} step={0.01} onChange={(v) => setFilter({ tintAmount: Math.max(0, Math.min(0.4, v)) })} />
          </div>
          <button type="button" className="btn btn-xs btn-secondary" onClick={() => patch({ filter: defaultFilter() })}>Reset colour filter</button>
          {clip.kind === 'scene' && (
            <label className="ed-check"><input type="checkbox" checked={!!clip.burnSubtitles} onChange={(e) => patch({ burnSubtitles: e.target.checked })} /> Burn Bangla subtitles inside the scene too</label>
          )}

          <h4 className="ed-sub">Zoom / pan keyframes <button type="button" className="btn btn-xs btn-secondary" onClick={addZoomKey}><Plus size={11} /> Add at {formatClock(time - clip.start)}</button></h4>
          {zoomKeys.length === 0 ? (
            <p className="mod-fine">No keyframes. Add one at the playhead, then another later to animate zoom or pan.</p>
          ) : (
            <div className="ed-zoom-list">
              {[...zoomKeys].sort((a, b) => a.t - b.t).map((k, i) => (
                <div key={i} className="ed-zoom-row">
                  <Num label="t" value={k.t} min={0} max={clip.duration} step={0.05} onChange={(v) => updateZoomKey(i, { t: Math.max(0, Math.min(clip.duration, v)) })} />
                  <Num label="Zoom" value={k.scale} min={0.6} max={2.5} step={0.01} onChange={(v) => updateZoomKey(i, { scale: v })} />
                  <Num label="Pan X" value={k.x} min={-150} max={150} step={1} onChange={(v) => updateZoomKey(i, { x: v })} />
                  <Num label="Pan Y" value={k.y} min={-80} max={80} step={1} onChange={(v) => updateZoomKey(i, { y: v })} />
                  <button type="button" className="icon-btn icon-btn-xs" onClick={() => removeZoomKey(i)} aria-label="Remove zoom keyframe"><Trash2 size={12} /></button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {clip.kind === 'text' && (
        <>
          <h4 className="ed-sub">Text & style</h4>
          <label className="ed-field"><span>Text (Bangla spelling corrector is applied on screen and export)</span><textarea rows={3} value={clip.text || ''} onChange={(e) => patch({ text: e.target.value })} /></label>
          <label className="ed-field"><span>Speaker label (optional)</span><input value={clip.speaker || ''} onChange={(e) => patch({ speaker: e.target.value || undefined })} placeholder="Shown above the caption in yellow" /></label>
          <div className="ed-field-row">
            <Num label="Font size" value={style.fontSize} min={14} max={96} step={1} onChange={(v) => patchStyle({ fontSize: Math.max(12, Math.min(100, v)) })} />
            <label className="ed-field"><span>Position</span>
              <select value={style.position} onChange={(e) => patchStyle({ position: e.target.value as TextStyle['position'] })}>
                <option value="top">Top</option><option value="center">Centre (title card)</option><option value="bottom">Bottom (caption)</option>
              </select>
            </label>
          </div>
          <div className="ed-field-row">
            <label className="ed-field"><span>Text colour</span><input type="color" value={style.color} onChange={(e) => patchStyle({ color: e.target.value })} /></label>
            <label className="ed-field"><span>Box colour</span><input type="color" value={style.bg} onChange={(e) => patchStyle({ bg: e.target.value })} /></label>
          </div>
          <div className="ed-field-row">
            <Range label="Box opacity" value={style.bgOpacity} min={0} max={1} onChange={(v) => patchStyle({ bgOpacity: v })} />
            <label className="ed-field"><span>Align</span>
              <select value={style.align} onChange={(e) => patchStyle({ align: e.target.value as TextStyle['align'] })}>
                <option value="center">Centre</option><option value="left">Left</option><option value="right">Right</option>
              </select>
            </label>
          </div>
          <label className="ed-check"><input type="checkbox" checked={style.bold} onChange={(e) => patchStyle({ bold: e.target.checked })} /> Bold</label>
        </>
      )}

      {clip.track === 'voice' && (
        <>
          <h4 className="ed-sub">Voice line <span className="mod-chip is-mint"><AudioLines size={11} /> {clip.residentId ? resident?.voiceId || 'voice id' : 'narrator'}</span></h4>
          <label className="ed-field"><span>Line text</span><textarea rows={3} value={clip.text || ''} onChange={(e) => patch({ text: e.target.value })} /></label>
          <div className="ed-field-row">
            <label className="ed-field"><span>Speaker</span><input value={clip.speaker || ''} onChange={(e) => patch({ speaker: e.target.value || undefined })} /></label>
            <label className="ed-field"><span>Emotion</span><input value={clip.emotion || ''} onChange={(e) => patch({ emotion: e.target.value })} placeholder="খুশি, দুঃখ, শান্ত…" /></label>
          </div>
          <div className="ed-field-row">
            <label className="ed-field"><span>Voice type</span>
              <select value={clip.voicePresetId || resident?.voiceTraits.presetId || 'meye'} onChange={(e) => patch({ voicePresetId: e.target.value })}>
                <option value="gram-golpo">Warm storyteller (female)</option>
                <option value="meye">Warm female voice</option>
                <option value="chele">Clear male voice</option>
                <option value="baccha">Child voice</option>
                <option value="buro">Elder voice</option>
              </select>
            </label>
            <Num label="Pitch" value={clip.voicePitch ?? resident?.voiceTraits.pitch ?? 1} min={0.5} max={1.8} step={0.02} onChange={(v) => patch({ voicePitch: v })} />
          </div>
          <div className="ed-field-row">
            <Num label="Rate" value={clip.voiceRate ?? resident?.voiceTraits.rate ?? 0.95} min={0.5} max={1.6} step={0.02} onChange={(v) => patch({ voiceRate: v })} />
            <button type="button" className="btn btn-xs btn-secondary ed-voice-test" onClick={() => speakBrowserLine(clip.text || '', { presetId: (clip.voicePresetId || 'meye') as Resident['voiceTraits']['presetId'], pitch: clip.voicePitch ?? 1, rate: clip.voiceRate ?? 0.95 }, clip.emotion || '')}>Test browser voice</button>
          </div>
          <p className="mod-fine">Voice audio is generated from this text at play/export. Lip sync follows the same syllable timing. {voiceLabel('synth-voice')} is used when free HTTP TTS is blocked.</p>
        </>
      )}

      <div className="ed-insp-actions">
        <button type="button" className="btn btn-sm btn-secondary" onClick={splitHere} disabled={!resize.newId} title="Split the selected clip at the playhead"><Scissors size={13} /> Split at playhead</button>
        <button type="button" className="btn btn-sm btn-secondary" onClick={dup}><Copy size={13} /> Duplicate</button>
        <button type="button" className="btn btn-sm btn-danger" onClick={del}><Trash2 size={13} /> Delete clip</button>
      </div>
    </aside>
  );
}

/* ------------------------------- Editor page -------------------------------- */

export function EditorPage() {
  const projects = useProjects();
  const world = useWorld();
  const residents = world.residents;
  const residentsMap = useMemo(() => new Map(residents.map((r) => [r.id, r])), [residents]);
  const initialProject = projects.find((p) => p.id === loadCurrentProjectId()) ?? projects[0];
  const [projectId, setProjectId] = useState(initialProject?.id || '');
  const project = projects.find((p) => p.id === projectId) ?? projects[0] ?? null;
  const [doc, setDoc] = useState<TimelineDoc | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error' | 'idle'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const player = useTimelinePlayer(doc, residents);
  const docRef = useRef<TimelineDoc | null>(null);
  docRef.current = doc;
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;
  const lastSavedRef = useRef<string>('null');
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{ type: 'move' | 'trim-start' | 'trim-end'; clipId: string; startX: number; origStart: number; origEnd: number; laneW: number; duration: number; moved: boolean } | null>(null);

  // Load the saved timeline for the selected project.
  useEffect(() => {
    if (!projectId) return;
    const loaded = loadTimeline(projectId);
    lastSavedRef.current = JSON.stringify(loaded);
    setDoc(loaded);
    setSelectedId(null);
    setSaveState(loaded ? 'saved' : 'idle');
    setSaveError(null);
  }, [projectId]);

  // Keep projectId valid if projects change.
  useEffect(() => {
    if (projects.length && !projects.some((p) => p.id === projectId)) setProjectId(projects[0].id);
  }, [projects, projectId]);

  // Debounced autosave.
  useEffect(() => {
    if (!doc || doc.projectId !== projectId) return;
    const serialized = JSON.stringify(doc);
    if (serialized === lastSavedRef.current) return;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      const res = saveTimeline(doc);
      lastSavedRef.current = serialized;
      if (res.ok) {
        setSaveState('saved');
        setSaveError(res.error || null);
      } else {
        setSaveState('error');
        setSaveError(res.error || 'Could not save the timeline.');
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [doc, projectId]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const applyDoc = useCallback((next: TimelineDoc) => setDoc(next), []);

  const autoFill = async () => {
    setError(null);
    if (!project) return;
    const plan = project.plan;
    if (!plan) {
      setError('This project has no saved scene plan yet. Open Agentics, create a plan, then return here.');
      return;
    }
    setNotice('Fetching real Bengali voices for the lines (cached after the first time)…');
    const prime = await primeVoicesForPlan(plan);
    const built = buildAutoEditTimeline(plan, { editPlan: plan.editPlan || null });
    built.projectId = project.id;
    lastSavedRef.current = JSON.stringify(loadTimeline(project.id));
    setDoc(built);
    setSelectedId(built.clips.find((c) => c.kind === 'scene')?.id || null);
    player.seek(0);
    setNotice(`Timeline filled from “${plan.title}”: ${built.clips.filter((c) => c.kind === 'scene').length} scene clips, voice, captions, music and SFX. Voice audio: ${prime.real}/${prime.total} lines real Bengali TTS${prime.synth ? `, ${prime.synth} synthetic fallback` : ''}.`);
  };

  const newBlank = () => {
    if (!project) return;
    const d = blankTimeline(project.id, project.name);
    lastSavedRef.current = JSON.stringify(loadTimeline(project.id));
    setDoc(d);
    setSelectedId(null);
    setNotice('New empty timeline started. Add clips from the library on the left.');
  };

  const addScene = (scene: PlanScene) => {
    const d = docRef.current;
    if (!d) return;
    const start = d.clips.filter((c) => c.track === 'video').reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const clip = sceneClipFromPlan(scene, Number(start.toFixed(2)));
    setDoc(addClip(d, clip));
    setSelectedId(clip.id);
    player.seek(clip.start);
    setNotice(`Added scene ${scene.index} to the video track.`);
  };

  const addText = () => {
    const d = docRef.current;
    if (!d) return;
    const clip: TimelineClip = {
      id: uidT('text'),
      track: 'text',
      kind: 'text',
      name: 'Text / caption',
      start: Number(player.time.toFixed(2)),
      duration: 2.5,
      inPoint: 0,
      text: 'নতুন লেখা',
      textStyle: defaultTextStyle({ fontSize: 36, bgOpacity: 0.72 }),
      opacity: 1,
      volume: 1,
      fadeIn: 0.15,
      fadeOut: 0.15,
      transition: 'cut',
      filter: defaultFilter(),
    };
    setDoc(addClip(d, clip));
    setSelectedId(clip.id);
    setNotice('Text clip added at the playhead. Edit its text and style in the inspector.');
  };

  const addMusic = () => {
    const d = docRef.current;
    if (!d) return;
    const clip: TimelineClip = {
      id: uidT('music'),
      track: 'music',
      kind: 'audio',
      name: 'Music · gentle village flute bed',
      start: 0,
      duration: Math.max(10, Math.ceil(d.duration)),
      inPoint: 0,
      sfxId: 'flute-bed',
      opacity: 1,
      volume: 0.3,
      fadeIn: 1,
      fadeOut: 1.5,
      transition: 'cut',
      filter: defaultFilter(),
    };
    setDoc(addClip(d, clip));
    setSelectedId(clip.id);
  };

  const addSfx = (cue: string) => {
    const d = docRef.current;
    if (!d) return;
    const clip: TimelineClip = {
      id: uidT('sfx'),
      track: 'sfx',
      kind: 'audio',
      name: `SFX · ${cue}`,
      start: Number(player.time.toFixed(2)),
      duration: cue === 'birds' ? 2.2 : cue === 'chime' || cue === 'bell' ? 1.7 : cue === 'whoosh' ? 0.85 : 1.2,
      inPoint: 0,
      sfxId: cue,
      opacity: 1,
      volume: 0.45,
      fadeIn: 0.04,
      fadeOut: 0.1,
      transition: 'cut',
      filter: defaultFilter(),
    };
    setDoc(addClip(d, clip));
    setSelectedId(clip.id);
  };

  const onImageFile = async (file: File | undefined) => {
    const d = docRef.current;
    if (!d || !file) return;
    setError(null);
    if (!file.type.startsWith('image/')) { setError('Choose an image file (JPG, PNG, WebP).'); return; }
    if (file.size > 4 * 1024 * 1024) { setError('Image is larger than 4 MB. Use a smaller image so it saves in browser storage.'); return; }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const clip: TimelineClip = {
        id: uidT('img'),
        track: 'overlay',
        kind: 'image',
        name: file.name,
        start: Number(player.time.toFixed(2)),
        duration: 3,
        inPoint: 0,
        src: dataUrl,
        mime: file.type,
        x: 0.5,
        y: 0.28,
        scale: 1,
        rotation: 0,
        opacity: 0.95,
        volume: 1,
        fadeIn: 0.2,
        fadeOut: 0.2,
        transition: 'fade',
        filter: defaultFilter(),
      };
      setDoc(addClip(docRef.current || d, clip));
      setSelectedId(clip.id);
      setNotice('Image overlay added to the Overlay / PiP track at the playhead.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read the image.');
    }
  };

  const onAudioFile = async (file: File | undefined) => {
    const d = docRef.current;
    if (!d || !file) return;
    setError(null);
    if (!file.type.startsWith('audio/')) { setError('Choose an audio file (MP3, WAV, OGG, M4A).'); return; }
    if (file.size > 6 * 1024 * 1024) { setError('Audio is larger than 6 MB. Use a shorter clip so it saves in browser storage.'); return; }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const dur = await probeAudioDuration(dataUrl);
      const clip: TimelineClip = {
        id: uidT('aud'),
        track: 'music',
        kind: 'audio',
        name: file.name,
        start: Number(player.time.toFixed(2)),
        duration: Math.max(0.5, Math.min(120, dur || 10)),
        inPoint: 0,
        src: dataUrl,
        mime: file.type,
        opacity: 1,
        volume: 0.8,
        fadeIn: 0.1,
        fadeOut: 0.2,
        transition: 'cut',
        filter: defaultFilter(),
      };
      setDoc(addClip(docRef.current || d, clip));
      setSelectedId(clip.id);
      setNotice(`Audio clip added (${clip.duration.toFixed(1)}s). Move it to the SFX or Voice track in the inspector if needed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read the audio file.');
    }
  };

  const seekFromPointer = (e: React.PointerEvent<HTMLDivElement>, lane: boolean) => {
    const d = docRef.current;
    if (!d) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    player.seek(p * d.duration);
    if (lane) setSelectedId(null);
  };

  const onClipPointerDown = (e: React.PointerEvent<HTMLElement>, clip: TimelineClip, type: 'move' | 'trim-start' | 'trim-end') => {
    const d = docRef.current;
    if (!d) return;
    e.stopPropagation();
    e.preventDefault();
    const lane = (e.currentTarget.closest('.ed-lane') as HTMLElement | null) || (e.currentTarget.parentElement?.closest('.ed-lane') as HTMLElement | null);
    const laneW = lane?.getBoundingClientRect().width || 900;
    dragRef.current = { type, clipId: clip.id, startX: e.clientX, origStart: clip.start, origEnd: clip.start + clip.duration, laneW, duration: d.duration, moved: false };
    setSelectedId(clip.id);
    if (type === 'move') setDraggingId(clip.id);
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp, { once: true });
  };

  const onWindowPointerMove = useCallback((e: PointerEvent) => {
    const drag = dragRef.current;
    const d = docRef.current;
    if (!drag || !d) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 3) drag.moved = true;
    if (!drag.moved && drag.type === 'move') return;
    const deltaT = (dx / Math.max(80, drag.laneW)) * drag.duration;
    if (drag.type === 'move') {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const laneEl = el?.closest('[data-track]') as HTMLElement | null;
      const targetTrack = (laneEl?.dataset.track as TrackKind | undefined) || undefined;
      setDoc(moveClip(d, drag.clipId, drag.origStart + deltaT, targetTrack));
    } else if (drag.type === 'trim-end') {
      setDoc(trimClip(d, drag.clipId, 'end', drag.origEnd + deltaT));
    } else {
      setDoc(trimClip(d, drag.clipId, 'start', drag.origStart + deltaT));
    }
  }, []);

  const onWindowPointerUp = useCallback(() => {
    window.removeEventListener('pointermove', onWindowPointerMove);
    dragRef.current = null;
    setDraggingId(null);
  }, [onWindowPointerMove]);

  useEffect(() => {
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
    };
  }, [onWindowPointerMove]);

  const selectedClip = doc && selectedId ? doc.clips.find((c) => c.id === selectedId) || null : null;
  const laneDuration = Math.max(1, doc?.duration || 1);
  const planScenes = project?.plan?.scenes || [];

  const doSplit = () => {
    const d = docRef.current;
    if (!d || !selectedId) return;
    const r = splitClip(d, selectedId, player.time);
    if (r.newId) {
      setDoc(r.doc);
      setSelectedId(r.newId);
      setNotice('Clip split at the playhead.');
    } else {
      setNotice('Move the playhead inside the selected clip to split it.');
    }
  };
  const doDelete = () => {
    const d = docRef.current;
    if (!d || !selectedId) return;
    setDoc(removeClip(d, selectedId));
    setSelectedId(null);
  };
  const doDuplicate = () => {
    const d = docRef.current;
    if (!d || !selectedId) return;
    const r = duplicateClip(d, selectedId);
    if (r.newId) { setDoc(r.doc); setSelectedId(r.newId); }
  };

  // Ruler ticks.
  const ticks = useMemo(() => {
    const step = laneDuration <= 20 ? 1 : laneDuration <= 45 ? 2 : laneDuration <= 90 ? 5 : 10;
    const out: number[] = [];
    for (let t = 0; t <= laneDuration + 0.001; t += step) out.push(Math.round(t * 100) / 100);
    return out;
  }, [laneDuration]);

  return (
    <div className="mod-page is-editor">
      <header className="mod-page-head ed-head">
        <div>
          <span className="eyebrow"><Clapperboard size={12} /> Multi-track timeline editor</span>
          <h1>Timeline Editor</h1>
          <p>Stack video scenes, image overlays, titles and captions, per-character voice, music and sound effects. Drag to move, trim edges, split, add filters and zoom keyframes, then export MP4 or WebM with sound and no watermark.</p>
        </div>
        <div className="mod-head-actions ed-head-actions">
          <label className="ed-project-pick">
            <span>Project</span>
            <select value={projectId} onChange={(e) => { setProjectId(e.target.value); setActiveProjectId(e.target.value); setNotice(null); setError(null); }} disabled={!projects.length}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name || 'Untitled scene'}{p.plan ? ' · has plan' : ''}</option>)}
            </select>
          </label>
          <button type="button" className="btn btn-primary" onClick={autoFill}><Sparkles size={15} /> Auto-fill from plan</button>
          <button type="button" className="btn btn-secondary" onClick={newBlank}><Plus size={15} /> New blank timeline</button>
          <span className={`ed-save-chip is-${saveState}`}>
            {saveState === 'saving' ? <Loader2 size={12} className="spin" /> : saveState === 'saved' ? <Check size={12} /> : null}
            {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved in this browser' : saveState === 'error' ? 'Not saved' : 'No timeline yet'}
          </span>
        </div>
      </header>

      {notice && <div className="mod-notice" role="status"><Check size={14} /> {notice}</div>}
      {error && (
        <div className="mod-error" role="alert">
          <div className="mod-error-head"><AlertTriangle size={17} /><b>Editor notice</b></div>
          <p>{error}</p>
          <div className="mod-error-actions">
            <a href="#/app/agentics" className="btn btn-sm btn-primary"><Bot size={14} /> Open Agentics</a>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setError(null)}>Dismiss</button>
          </div>
        </div>
      )}
      {saveSaveError(saveError)}

      <div className="ed-top">
        <aside className="mod-card ed-library" aria-label="Media library">
          <div className="mod-section-head">
            <h2>Media library</h2>
            <p>Add clips at the playhead ({formatClock(player.time)}).</p>
          </div>
          <div className="ed-lib-actions">
            <button type="button" className="btn btn-sm btn-secondary btn-full" onClick={addText} disabled={!doc}><Type size={14} /> Add text / caption</button>
            <button type="button" className="btn btn-sm btn-secondary btn-full" onClick={() => imgInputRef.current?.click()} disabled={!doc}><ImageIcon size={14} /> Add image / PiP overlay</button>
            <input ref={imgInputRef} type="file" accept="image/*" className="sr-only" onChange={(e) => { void onImageFile(e.target.files?.[0]); e.target.value = ''; }} />
            <button type="button" className="btn btn-sm btn-secondary btn-full" onClick={() => audioInputRef.current?.click()} disabled={!doc}><Upload size={14} /> Upload audio clip</button>
            <input ref={audioInputRef} type="file" accept="audio/*" className="sr-only" onChange={(e) => { void onAudioFile(e.target.files?.[0]); e.target.value = ''; }} />
            <button type="button" className="btn btn-sm btn-secondary btn-full" onClick={addMusic} disabled={!doc}><Music size={14} /> Add music bed</button>
          </div>
          <div className="ed-lib-sub">
            <span>Sound effects</span>
            <div className="ed-sfx-chips">
              {['whoosh', 'birds', 'chime', 'splash', 'thump', 'bell'].map((cue) => (
                <button key={cue} type="button" className="sample-chip" onClick={() => addSfx(cue)} disabled={!doc}>{cue}</button>
              ))}
            </div>
          </div>
          {planScenes.length > 0 && (
            <div className="ed-lib-sub">
              <span>Scenes from “{project?.plan?.title}”</span>
              <div className="ed-lib-scenes">
                {planScenes.map((s) => (
                  <button key={s.id} type="button" className="ed-lib-scene" onClick={() => addScene(s)} disabled={!doc} title={`Add scene ${s.index} to the video track`}>
                    <b>{s.index}. {s.title}</b>
                    <small>{s.locationNameBn} · {s.duration.toFixed(1)}s · +</small>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="ed-lib-sub">
            <span>Clips on this timeline ({doc?.clips.length || 0})</span>
            {!doc || doc.clips.length === 0 ? (
              <p className="mod-fine">No clips yet. Use <b>Auto-fill from plan</b> or add clips above.</p>
            ) : (
              <div className="ed-lib-list">
                {[...doc.clips].sort((a, b) => a.start - b.start).map((c) => (
                  <button key={c.id} type="button" className={`ed-lib-item is-${c.track} ${selectedId === c.id ? 'is-selected' : ''}`} onClick={() => { setSelectedId(c.id); player.seek(c.start); }} title={`${c.name} · ${c.start.toFixed(2)}s`}>
                    <span className="ed-lib-dot" />
                    <span className="ed-lib-item-name">{c.name}</span>
                    <small>{c.duration.toFixed(1)}s</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        <div className="ed-center">
          {doc ? (
            <>
              <div className="mod-card ed-preview-card">
                <TimelinePreview doc={doc} residents={residents} player={player} />
                <div className="ed-preview-meta">
                  <span className="mod-chip"><Video size={12} /> {doc.clips.filter((c) => c.kind === 'scene').length} scene clips</span>
                  <span className="mod-chip"><Users size={12} /> {doc.clips.filter((c) => c.track === 'voice').length} voice lines</span>
                  <span className="mod-chip"><Type size={12} /> {doc.clips.filter((c) => c.kind === 'text').length} text clips</span>
                  <span className="mod-chip"><Volume2 size={12} /> {doc.clips.filter((c) => c.track === 'music' || c.track === 'sfx').length} music/SFX</span>
                  <span className="mod-chip">{doc.duration.toFixed(1)}s · {doc.fps} fps · 1280×720</span>
                </div>
                {doc.notes.length > 0 && (
                  <details className="ed-notes">
                    <summary>Auto-edit notes</summary>
                    <ul>{doc.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
                  </details>
                )}
              </div>
              {project?.plan && (
                <div className="ed-quick-links">
                  <a href="#/app/agentics/video-editing" className="mod-inline-link"><Scissors size={13} /> Video Editing Automation (EDL agents)</a>
                  <a href="#/studio" className="mod-inline-link"><Film size={13} /> Classic Studio Editor</a>
                </div>
              )}
            </>
          ) : (
            <div className="mod-card ed-empty">
              <div className="mod-empty">
                <span className="mod-empty-icon"><Clapperboard size={24} /></span>
                <h3>No timeline for this project yet</h3>
                <p>Press <b>Auto-fill from plan</b> to build a full multi-track timeline from the saved scene plan (scenes, voice, captions, music, SFX). Or start a blank timeline and add clips yourself.</p>
                <div className="mod-head-actions ed-empty-actions">
                  <button type="button" className="btn btn-primary" onClick={autoFill}><Sparkles size={15} /> Auto-fill from plan</button>
                  <button type="button" className="btn btn-secondary" onClick={newBlank}><Plus size={15} /> New blank timeline</button>
                  <a href="#/app/agentics" className="btn btn-secondary"><Wand2 size={15} /> Create a plan first</a>
                </div>
              </div>
            </div>
          )}
        </div>

        {doc && selectedClip ? (
          <ClipInspector doc={doc} clip={selectedClip} time={player.time} residents={residentsMap} onDoc={applyDoc} onSelect={setSelectedId} />
        ) : (
          <aside className="mod-card ed-inspector is-empty" aria-label="Clip inspector">
            <div className="ed-insp-head">
              <span className="eyebrow"><Clapperboard size={12} /> Inspector</span>
              <h3>{doc ? 'Select a clip' : 'Nothing selected'}</h3>
            </div>
            <p className="mod-fine">Click a clip on the timeline or in the media library to edit its timing, trim, transition, colour filter, zoom/pan keyframes, text style, voice or volume.</p>
            <ul className="ed-tips">
              <li><b>Move:</b> drag a clip left or right, or drag it onto another compatible track.</li>
              <li><b>Trim:</b> drag the thin handles on the left or right edge of a clip.</li>
              <li><b>Split:</b> put the playhead inside a clip and press <b>Split at playhead</b>.</li>
              <li><b>Preview:</b> press Play above the timeline. Click the picture to play or pause.</li>
              <li><b>Export:</b> use <b>Render &amp; export video</b> below the timeline.</li>
            </ul>
          </aside>
        )}
      </div>

      {doc && (
        <section className="mod-card ed-timeline" aria-label="Timeline tracks">
          <div className="ed-tl-toolbar">
            <div className="ed-tl-tools">
              <button type="button" className="btn btn-sm btn-secondary" onClick={doSplit} disabled={!selectedClip} title="Split the selected clip at the playhead"><Scissors size={14} /> Split at playhead</button>
              <button type="button" className="btn btn-sm btn-secondary" onClick={doDuplicate} disabled={!selectedClip}><Copy size={14} /> Duplicate</button>
              <button type="button" className="btn btn-sm btn-danger" onClick={doDelete} disabled={!selectedClip}><Trash2 size={14} /> Delete</button>
            </div>
            <div className="ed-tl-status">
              <span className="ed-tl-time">{formatClock(player.time)} <small>/ {formatClock(doc.duration)}</small></span>
              <span className="mod-fine">Drag clips to move · drag edge handles to trim · click a lane to move the playhead</span>
            </div>
          </div>

          <div className="ed-ruler-row">
            <div className="ed-track-head is-ruler"><span>Time</span></div>
            <div className="ed-ruler" onPointerDown={(e) => seekFromPointer(e, false)}>
              {ticks.map((t) => (
                <span key={t} className="ed-tick" style={{ left: `${(t / laneDuration) * 100}%` }}>{t % 1 === 0 ? `${t}s` : t.toFixed(1)}</span>
              ))}
              <span className="ed-ruler-playhead" style={{ left: `${(player.time / laneDuration) * 100}%` }} />
            </div>
          </div>

          {TRACK_ORDER.map((track) => {
            const info = TRACK_INFO[track];
            const clips = doc.clips.filter((c) => c.track === track).sort((a, b) => a.start - b.start);
            return (
              <div key={track} className="ed-track-row">
                <div className="ed-track-head" style={{ borderLeftColor: info.color }}>
                  <b>{info.label}</b>
                  <small>{info.hint}</small>
                </div>
                <div className="ed-lane" data-track={track} onPointerDown={(e) => { if (e.target === e.currentTarget) seekFromPointer(e, true); }}>
                  {clips.length === 0 && <span className="ed-lane-empty">empty</span>}
                  {clips.map((clip) => {
                    const w = Math.max(2.2, (clip.duration / laneDuration) * 100);
                    const left = Math.max(0, Math.min(100 - Math.min(w, 100), (clip.start / laneDuration) * 100));
                    return (
                      <div
                        key={clip.id}
                        className={`ed-clip is-${track} ${selectedId === clip.id ? 'is-selected' : ''} ${draggingId === clip.id ? 'is-dragging' : ''} ${clip.kind === 'text' && clip.name === 'Title card' ? 'is-title' : ''}`}
                        style={{ left: `${left}%`, width: `${Math.min(w, 100 - left)}%` }}
                        onPointerDown={(e) => onClipPointerDown(e, clip, 'move')}
                        title={`${clip.name} · ${clip.start.toFixed(2)}s → ${(clip.start + clip.duration).toFixed(2)}s · ${clip.transition}`}
                      >
                        <span className="ed-trim is-left" onPointerDown={(e) => onClipPointerDown(e, clip, 'trim-start')} title="Drag to trim the start" />
                        <span className="ed-clip-label">{clip.kind === 'audio' && clip.track !== 'voice' ? <Volume2 size={11} /> : clip.kind === 'text' ? <Type size={11} /> : <Film size={11} />} {clip.name}</span>
                        <span className="ed-clip-dur">{clip.duration.toFixed(1)}s</span>
                        <span className="ed-trim is-right" onPointerDown={(e) => onClipPointerDown(e, clip, 'trim-end')} title="Drag to trim the end" />
                      </div>
                    );
                  })}
                  <span className="ed-lane-playhead" style={{ left: `${Math.min(100, (player.time / laneDuration) * 100)}%` }} />
                </div>
              </div>
            );
          })}
        </section>
      )}

      {doc && <TimelineExportBar doc={doc} residents={residents} onNote={(m) => setNotice(m)} />}
    </div>
  );
}

function saveSaveError(saveError: string | null) {
  if (!saveError) return null;
  return <div className="mod-notice is-warn" role="status"><AlertTriangle size={14} /> {saveError}</div>;
}

export default EditorPage;
