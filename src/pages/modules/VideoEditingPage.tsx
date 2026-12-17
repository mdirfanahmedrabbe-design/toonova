import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  Clapperboard,
  Download,
  Film,
  Loader2,
  Play,
  Scissors,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { EditPlan, PlanRunProgress, Resident } from '../../lib/world/types';
import { AllModelsFailedError } from '../../lib/agents/pool';
import { generateEditPlan, makeLocalEditPlan } from '../../lib/agents/engine';
import { loadCurrentProjectId, setActiveProjectId, updateSavedPlan, useProjects, useWorld } from '../../lib/world/store';
import {
  buildAutoEditTimeline,
  describeTimeline,
  loadTimeline,
  saveTimeline,
  updateClip,
  type TimelineClip,
  type TimelineDoc,
  type TransitionKind,
} from '../../lib/video/timeline';
import { primeVoicesForPlan } from '../../lib/video/voice';
import { AgentRunPanel, EditPlanView } from '../../components/modules/PlanView';
import { TimelinePreview } from '../../components/editor/TimelinePreview';
import { TimelineExportBar } from '../../components/editor/TimelineExportBar';
import { useTimelinePlayer } from '../../components/editor/useTimelinePlayer';

type TransitionMode = 'auto' | 'cut' | 'fade' | 'slide' | 'mix';

interface Tweaks {
  transitionMode: TransitionMode;
  musicVolume: number;
  warmth: number;
  captions: boolean;
  music: boolean;
}

const DEFAULT_TWEAKS: Tweaks = { transitionMode: 'auto', musicVolume: 0.3, warmth: 0.06, captions: true, music: true };

function applyTweaks(input: TimelineDoc, tw: Tweaks): TimelineDoc {
  let doc = input;
  if (tw.transitionMode !== 'auto') {
    const sceneClips = doc.clips.filter((c) => c.kind === 'scene').sort((a, b) => a.start - b.start);
    const transitions = new Map<string, TransitionKind>();
    sceneClips.forEach((c, i) => {
      let tr: TransitionKind = 'cut';
      if (i > 0) {
        tr = tw.transitionMode === 'cut' ? 'cut' : tw.transitionMode === 'fade' ? 'fade' : tw.transitionMode === 'slide' ? 'slide' : i % 2 === 1 ? 'slide' : 'fade';
      }
      transitions.set(c.id, tr);
    });
    sceneClips.forEach((c, i) => {
      const tr = transitions.get(c.id) || 'cut';
      const next = sceneClips[i + 1];
      const nextTr = next ? transitions.get(next.id) || 'cut' : 'cut';
      doc = updateClip(doc, c.id, {
        transition: tr,
        fadeIn: tr === 'fade' ? 0.32 : 0,
        fadeOut: nextTr === 'fade' ? 0.32 : 0,
      });
    });
  }
  const clips = doc.clips.map((c) => {
    if (c.track === 'music' && !c.src) return { ...c, volume: tw.musicVolume };
    if (c.kind === 'scene') return { ...c, filter: { ...c.filter, tintAmount: tw.warmth } };
    return c;
  });
  return { ...doc, clips, updatedAt: Date.now() };
}

export function VideoEditingPage() {
  const projects = useProjects();
  const world = useWorld();
  const residents: Resident[] = world.residents;
  const initialProject = projects.find((p) => p.id === loadCurrentProjectId()) ?? projects[0];
  const [projectId, setProjectId] = useState(initialProject?.id || '');
  const project = projects.find((p) => p.id === projectId) ?? projects[0];
  const plan = project?.plan ?? null;
  const [instruction, setInstruction] = useState('Trim dead air, keep simple cuts, soft fades between scenes and a gentle flute mood.');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<PlanRunProgress | null>(null);
  const [edit, setEdit] = useState<EditPlan | null>(plan?.editPlan ?? null);
  const [doc, setDoc] = useState<TimelineDoc | null>(null);
  const [tweaks, setTweaks] = useState<Tweaks>(DEFAULT_TWEAKS);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const player = useTimelinePlayer(doc, residents);
  const timelineSummary = useMemo(() => (doc ? describeTimeline(doc) : []), [doc]);

  // Load project edit plan and saved timeline when the project changes.
  useEffect(() => {
    const p = projects.find((x) => x.id === projectId) ?? projects[0];
    setEdit(p?.plan?.editPlan ?? null);
    const saved = p ? loadTimeline(p.id) : null;
    setDoc(saved);
    if (saved) {
      const musicClip = saved.clips.find((c) => c.track === 'music' && !c.src);
      const sceneClip = saved.clips.find((c) => c.kind === 'scene');
      setTweaks({
        ...DEFAULT_TWEAKS,
        musicVolume: musicClip ? musicClip.volume : 0,
        warmth: sceneClip ? sceneClip.filter.tintAmount : 0.06,
        captions: saved.clips.some((c) => c.kind === 'text' && c.name.startsWith('Caption')),
        music: !!musicClip,
      });
    } else {
      setTweaks(DEFAULT_TWEAKS);
    }
    setError(null);
    setNotice(null);
    setProgress(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, projects.length]);

  const changeProject = (id: string) => {
    setProjectId(id);
    setActiveProjectId(id);
    setNotice(null);
    setError(null);
    setProgress(null);
  };

  const buildTimeline = async (editOverride?: EditPlan | null, tweakOverride?: Partial<Tweaks>) => {
    if (!plan) {
      setError('This project has no saved scene plan yet. Create one in Agentics first.');
      return null;
    }
    setError(null);
    setBuilding(true);
    try {
      const tw = { ...tweaks, ...(tweakOverride || {}) };
      const edl = editOverride !== undefined ? editOverride : edit || plan.editPlan || null;
      // Fetch + cache real Bengali voices for every line first, so caption and clip lengths match the audio.
      const prime = await primeVoicesForPlan(plan);
      const built = buildAutoEditTimeline(plan, {
        editPlan: edl,
        includeCaptions: tw.captions,
        includeMusic: tw.music,
      });
      built.projectId = project?.id || plan.projectId;
      const next = applyTweaks(built, tw);
      const saved = saveTimeline(next);
      setDoc(next);
      player.seek(0);
      setNotice(
        `Timeline built from “${plan.title}”: ${built.clips.filter((c) => c.kind === 'scene').length} scene clips, ${built.clips.filter((c) => c.track === 'voice').length} voice clips, ${built.clips.filter((c) => c.kind === 'text').length} text clips, music and SFX. Voice audio: ${prime.real}/${prime.total} lines real Bengali TTS${prime.cached ? ` (${prime.cached} from cache)` : ''}${prime.synth ? `, ${prime.synth} synthetic fallback` : ''}.${saved.error ? ` ${saved.error}` : ''}`,
      );
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the timeline.');
      return null;
    } finally {
      setBuilding(false);
    }
  };

  const runAgents = async (useLocal = false) => {
    if (!plan) return;
    setRunning(true);
    setError(null);
    setNotice(null);
    setProgress(null);
    try {
      let result: EditPlan;
      if (useLocal) {
        result = makeLocalEditPlan(plan, instruction);
        setProgress({ phase: 'done', message: 'Local edit plan ready.', roles: result.agentsUsed, logs: [] });
      } else {
        result = await generateEditPlan(plan, instruction, {
          onProgress: (p) => setProgress({ phase: p.phase, message: p.message, roles: p.roles, logs: p.logs, modelUsed: p.modelUsed }),
        });
      }
      updateSavedPlan({ ...plan, editPlan: result });
      setEdit(result);
      void buildTimeline(result);
      setNotice('Edit plan (EDL) saved to the project and the multi-track timeline was rebuilt from it.');
    } catch (err) {
      if (err instanceof AllModelsFailedError) setError(err.honestBn);
      else setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setRunning(false);
    }
  };

  const patchDoc = (mutator: (d: TimelineDoc) => TimelineDoc, save = true) => {
    setDoc((prev) => {
      if (!prev) return prev;
      const next = { ...mutator(prev), updatedAt: Date.now() };
      if (save) saveTimeline(next);
      return next;
    });
  };

  const setTransitionMode = (mode: TransitionMode) => {
    const tw = { ...tweaks, transitionMode: mode };
    setTweaks(tw);
    patchDoc((d) => applyTweaks(d, tw));
  };
  const setMusicVolume = (v: number) => {
    const tw = { ...tweaks, musicVolume: v };
    setTweaks(tw);
    patchDoc((d) => ({ ...d, clips: d.clips.map((c) => (c.track === 'music' && !c.src ? { ...c, volume: v } : c)) }));
  };
  const setWarmth = (v: number) => {
    const tw = { ...tweaks, warmth: v };
    setTweaks(tw);
    patchDoc((d) => ({ ...d, clips: d.clips.map((c) => (c.kind === 'scene' ? { ...c, filter: { ...c.filter, tintAmount: v } } : c)) }));
  };
  const toggleCaptions = (on: boolean) => {
    const next = { ...tweaks, captions: on };
    setTweaks(next);
    if (doc) void buildTimeline(undefined, next);
  };
  const toggleMusic = (on: boolean) => {
    const next = { ...tweaks, music: on };
    setTweaks(next);
    if (doc) buildTimeline(undefined, next);
  };

  const openEditor = () => {
    if (plan?.projectId) setActiveProjectId(plan.projectId);
    window.location.hash = '#/app/editor';
  };

  const sceneCount = doc ? doc.clips.filter((c) => c.kind === 'scene').length : 0;

  return (
    <div className="mod-page">
      <header className="mod-page-head">
        <span className="eyebrow"><Scissors size={12} /> Agentics › Video Editing Automation</span>
        <h1>Video Editing Automation</h1>
        <p>Pick a project with a saved scene plan. The auto-edit agents build an edit decision list (trims, cuts, transitions, captions, music cues). Then one press fills a real multi-track timeline: scene clips, per-character voice, Bangla captions, title card, music bed and SFX. Tweak it here or in the full editor, preview it, and render MP4/WebM.</p>
        <p className="mod-stage-note"><AlertTriangle size={14} /> Stage 3: the timeline is built from the saved plan and rendered in your browser. EDL agents are optional — the timeline can be built directly from the plan with gentle default cuts, or rebuilt from the agent EDL.</p>
      </header>

      <section className="mod-card gen-card">
        <div className="gen-grid">
          <div className="gen-main">
            <label className="mod-field">
              <span>Edit instruction for the EDL agents (optional)</span>
              <textarea value={instruction} onChange={(e) => setInstruction(e.target.value)} rows={3} disabled={running} aria-label="Edit instruction" />
            </label>
            <div className="gen-samples">
              <span>Try:</span>
              {['Trim dead air, simple cuts, soft fades, no captions', 'Make it short and fast for Shorts, add captions', 'Keep it slow and warm, soft flute music, fade between scenes'].map((s) => (
                <button key={s} type="button" className="sample-chip" onClick={() => setInstruction(s)} disabled={running}>{s}</button>
              ))}
            </div>
          </div>
          <div className="gen-side">
            <label className="mod-field">
              <span>Project with a saved scene plan</span>
              <select value={projectId} onChange={(e) => changeProject(e.target.value)} disabled={running}>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name || 'Untitled scene'}{p.plan ? ` · ${p.plan.scenes.length} scenes` : ' · no plan'}</option>)}
              </select>
            </label>
            {plan ? (
              <div className="edit-source-plan">
                <b>{plan.title}</b>
                <small>{plan.scenes.length} scenes · {plan.totalDuration.toFixed(1)}s · {plan.source === 'local-draft' ? 'local draft plan' : 'agent plan'}</small>
              </div>
            ) : (
              <div className="edit-source-plan is-empty"><b>No saved scene plan</b><small>Create one in Agentics first.</small></div>
            )}
            <div className="gen-actions">
              <button type="button" className="btn btn-primary btn-full" onClick={() => buildTimeline()} disabled={running || building || !plan}>
                {building ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} {doc ? 'Rebuild timeline from plan' : 'Auto-fill timeline from plan'}
              </button>
              <button type="button" className="btn btn-secondary btn-full" onClick={() => void runAgents(false)} disabled={running || !plan}>
                {running ? <Loader2 size={15} className="spin" /> : <Scissors size={15} />} {running ? 'Editing agents at work…' : 'Run editing agents (EDL) → rebuild timeline'}
              </button>
              <button type="button" className="btn btn-secondary btn-full" onClick={() => void runAgents(true)} disabled={running || !plan}><Wand2 size={14} /> Local EDL draft (no AI) → rebuild timeline</button>
            </div>
            <p className="mod-fine">No API key needed. The timeline includes the scene clips, voice lines, captions, title card, music bed and SFX cues automatically.</p>
          </div>
        </div>
      </section>

      {progress && <AgentRunPanel progress={progress} running={running} />}
      {error && (
        <div className="mod-error" role="alert">
          <div className="mod-error-head"><AlertTriangle size={17} /><b>Could not finish this step</b></div>
          <p lang={/[অ-৿]/.test(error) ? 'bn' : undefined}>{error}</p>
          <div className="mod-error-actions">
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => buildTimeline()} disabled={!plan}><Sparkles size={14} /> Build timeline directly from plan</button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setError(null)}>Dismiss</button>
          </div>
        </div>
      )}
      {notice && <div className="mod-notice" role="status"><Check size={14} /> {notice}</div>}

      {!plan ? (
        <div className="mod-empty">
          <span className="mod-empty-icon"><Clapperboard size={22} /></span>
          <h3>No scene plan in this project yet</h3>
          <p>Auto editing needs a scene plan. Open Agentics, create a plan, then come back here to build the timeline and render the video.</p>
          <a href="#/app/agentics" className="btn btn-primary"><Bot size={15} /> Go to Agentics</a>
        </div>
      ) : (
        <>
          {doc && (
            <section className="mod-card ed-edit-summary">
              <div className="ed-edit-summary-head">
                <div>
                  <span className="eyebrow"><Film size={12} /> Auto-edited timeline</span>
                  <h2>{doc.name}</h2>
                  <p>{timelineSummary[0]}</p>
                </div>
                <div className="ed-edit-summary-actions">
                  <a href="#/app/editor" className="btn btn-primary" onClick={() => { if (project) setActiveProjectId(project.id); }}><Clapperboard size={15} /> Open in Multi-track Editor <ArrowRight size={14} /></a>
                  <button type="button" className="btn btn-secondary" onClick={() => buildTimeline()} disabled={building}><Sparkles size={14} /> Reset & rebuild from plan</button>
                </div>
              </div>
              <div className="ed-quick-tweaks">
                <label className="mod-field ed-quick-field">
                  <span>Scene transitions</span>
                  <select value={tweaks.transitionMode} onChange={(e) => setTransitionMode(e.target.value as TransitionMode)}>
                    <option value="auto">Auto from EDL / plan</option>
                    <option value="cut">Hard cuts only</option>
                    <option value="fade">Soft fades</option>
                    <option value="slide">Slide mix</option>
                    <option value="mix">Alternate slide + fade</option>
                  </select>
                </label>
                <label className="ed-range ed-quick-range">
                  <span>Music volume <b>{Math.round(tweaks.musicVolume * 100)}%</b></span>
                  <input type="range" min={0} max={0.8} step={0.01} value={tweaks.musicVolume} onChange={(e) => setMusicVolume(Number(e.target.value))} />
                </label>
                <label className="ed-range ed-quick-range">
                  <span>Warm colour tint <b>{Math.round(tweaks.warmth * 100)}%</b></span>
                  <input type="range" min={0} max={0.2} step={0.005} value={tweaks.warmth} onChange={(e) => setWarmth(Number(e.target.value))} />
                </label>
                <div className="ed-quick-checks">
                  <label className="ed-check"><input type="checkbox" checked={tweaks.captions} onChange={(e) => toggleCaptions(e.target.checked)} /> Bangla caption clips</label>
                  <label className="ed-check"><input type="checkbox" checked={tweaks.music} onChange={(e) => toggleMusic(e.target.checked)} /> Music bed</label>
                </div>
              </div>
              <div className="ed-edit-summary-foot">
                <span className="mod-chip is-mint"><Check size={12} /> Saved in this browser</span>
                <span className="mod-chip">{sceneCount} scene clips</span>
                <span className="mod-chip">{doc.clips.filter((c) => c.track === 'voice').length} voice lines</span>
                <span className="mod-chip">{doc.clips.filter((c) => c.kind === 'text').length} titles/captions</span>
                <span className="mod-chip">{doc.duration.toFixed(1)}s total</span>
                <span className="mod-fine">Quick changes apply to the timeline immediately and save. Use the full editor for per-clip trim, split, filter, keyframes and text style.</span>
              </div>
            </section>
          )}

          {doc ? (
            <>
              <section className="mod-card ed-preview-card">
                <div className="mod-section-head">
                  <h2><Play size={17} /> Preview the auto-edited timeline</h2>
                  <p>Play to check animation, lip sync, captions, title card, music and SFX. Click the picture to play or pause. The first playback may take a moment while the audio mix is built.</p>
                </div>
                <TimelinePreview doc={doc} residents={residents} player={player} />
                {doc.notes.length > 0 && (
                  <details className="ed-notes" open>
                    <summary>How this timeline was built</summary>
                    <ul>{doc.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
                  </details>
                )}
              </section>
              <TimelineExportBar doc={doc} residents={residents} onNote={(m) => setNotice(m)} />
            </>
          ) : (
            !building && (
              <div className="mod-empty">
                <span className="mod-empty-icon"><Sparkles size={22} /></span>
                <h3>Ready to auto-edit “{plan.title}”</h3>
                <p>Press <b>Auto-fill timeline from plan</b> above. One scene clip is placed per storyboard scene with the right village location and characters, dialogue goes on the voice track, captions and title card on the text track, plus a music bed and SFX cues.</p>
                <button type="button" className="btn btn-primary" onClick={() => buildTimeline()}><Sparkles size={15} /> Build the timeline now</button>
              </div>
            )
          )}

          {edit && (
            <details className="ed-edl-details" open={false}>
              <summary><Scissors size={14} /> Edit decision list (EDL) from the agents {edit.source === 'local-draft' ? '· local draft' : '· agent run'}</summary>
              <div className="ed-edl-body">
                <EditPlanView edit={edit} planTitle={plan.title} />
              </div>
            </details>
          )}
        </>
      )}

      {!plan && (
        <div className="mod-empty">
          <span className="mod-empty-icon"><Download size={22} /></span>
          <h3>Plan → video in three steps</h3>
          <p>1) Create a scene plan in Agentics. 2) Auto-fill the timeline here. 3) Preview, tweak and export MP4/WebM with voice, captions and music — no watermark.</p>
        </div>
      )}
    </div>
  );
}

export default VideoEditingPage;
