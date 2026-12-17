import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Camera,
  Check,
  Clapperboard,
  Copy,
  FileText,
  Film,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Play,
  Plus,
  Scissors,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Users,
  Video,
  Wand2,
} from 'lucide-react';
import type { PlanRunProgress, ScenePlan, VideoAnalysis } from '../../lib/world/types';
import { AGENT_ROLE_COUNT } from '../../lib/agents/roles';
import {
  AllModelsFailedError,
  FREE_MODELS,
  GEMINI_CONSOLE_URL,
  GEMINI_MODELS,
  HONEST_ALL_FAILED_BN,
  POOL_ORDER_NOTE,
  addGeminiKey,
  checkAllGeminiKeys,
  checkGeminiKey,
  maskKey,
  removeGeminiKey,
  testFreePool,
  usePoolSettings,
  type FreeProvider,
} from '../../lib/agents/pool';
import { generateScenePlan, makeLocalPlan, segmentsToTimings, type GeneratePlanInput } from '../../lib/agents/engine';
import { analyzeVideoFile, analyzeVideoUrl } from '../../lib/media';
import { loadCurrentProjectId, savePlanToProject, setActiveProjectId, useProjects, useWorld } from '../../lib/world/store';
import { VILLAGE_STYLE } from '../../lib/villageStyle';
import { VillageAvatar } from '../../components/modules/VillageArt';
import { AgentRunPanel, PlanView } from '../../components/modules/PlanView';
import { primeVoicesForPlan } from '../../lib/video/voice';
import { buildAutoEditTimeline, saveTimeline, type TimelineDoc } from '../../lib/video/timeline';
import { TimelinePreview } from '../../components/editor/TimelinePreview';
import { TimelineExportBar } from '../../components/editor/TimelineExportBar';
import { useTimelinePlayer } from '../../components/editor/useTimelinePlayer';

/** Stage 4: plain-language reference description used in the agent instruction. */
function referenceDetail(a: VideoAnalysis): string {
  const segs = a.segments
    .map((s, i) => `scene ${i + 1}: ${s.start.toFixed(1)}–${s.end.toFixed(1)}s, ${s.shotSizeBn || 'মাঝারি শট'} (${s.shotSize || 'medium'} shot), camera motion ${s.motionLabel || 'ধীর'}, ${s.hueName} tone, colour ${s.color}${a.audio?.present ? `, ${s.speechLikely ? 'speech likely — give this scene dialogue' : 'quiet — narration or music'}` : ''}`)
    .join('; ');
  const audioLine = a.audio?.present
    ? ` Audio track: ${a.audio.speechLikely ? 'speech-like sound detected' : 'no clear speech detected'} (${Math.round(a.audio.speechRatio * 100)}% voiced frames).`
    : ' No audio track was readable.';
  return `Detected segments with shot sizes and motion: ${segs}. Overall motion: ${a.motionLabel || 'ধীর'} (${a.motionLevel ?? 0}).${audioLine} Use exactly ${a.segments.length} scenes with these timings and match each scene's shot size ("shot" field: কাছের শট / মাঝারি শট / দূরের শট), camera ("camera" field) and activity to the reference.`;
}

/* ---------------------------------- Home ----------------------------------- */

const QUICK_LINKS: { href: string; title: string; text: string; icon: typeof Bot; tone: string }[] = [
  { href: '#/app/clone', title: 'Video Clone', text: 'যেকোনো ভিডিও দিন — এজেন্টরা দেখে নতুন চরিত্র ও আলাদা ব্যাকগ্রাউন্ড দিয়ে ক্লোন ভিডিও বানায়। Unlimited on-device.' , icon: Copy, tone: 'mint' },
  { href: '#/app/agentics', title: 'Agentics', text: 'One instruction → coordinator → parallel roles → one saved scene plan.', icon: Bot, tone: 'coral' },
  { href: '#/app/editor', title: 'Timeline Editor', text: 'Multi-track editor: scenes, overlays, titles, voice, music, SFX, filters and keyframes. Export MP4/WebM.', icon: Film, tone: 'blue' },
  { href: '#/app/characters', title: 'My Character', text: '100 permanent village residents with look, voice and default actions.', icon: Users, tone: 'mint' },
  { href: '#/app/story-to-video', title: 'Story To Video', text: 'Turn a full story into a village-cartoon storyboard plan.', icon: Clapperboard, tone: 'violet' },
  { href: '#/app/text-to-video', title: 'Text To Video', text: 'Turn a short text or topic into a scene plan.', icon: FileText, tone: 'blue' },
  { href: '#/app/photo-to-character', title: 'Photo To Character', text: 'Save a photo as a character reference and create a resident.', icon: Camera, tone: 'yellow' },
  { href: '#/app/video-to-video', title: 'Video To Video', text: 'Read timings and colours from a reference video, then plan.', icon: Video, tone: 'coral' },
  { href: '#/app/text-to-character', title: 'Text To Character', text: 'Describe a person and let character agents create the sheet.', icon: Type, tone: 'mint' },
  { href: '#/app/agentics/video-editing', title: 'Video Editing Automation', text: 'Auto-edit sub-flow: cuts, trims, transitions and captions.', icon: Scissors, tone: 'violet' },
];

export function HomePage() {
  const world = useWorld();
  const projects = useProjects();
  const plans = useMemo(
    () => projects.filter((p) => p.plan).map((p) => ({ project: p, plan: p.plan as ScenePlan })).sort((a, b) => (b.plan.updatedAt || 0) - (a.plan.updatedAt || 0)),
    [projects],
  );
  const latest = plans[0];
  const added = world.residents.filter((r) => !r.permanent).length;
  const cast = world.residents.slice(0, 8);

  return (
    <div className="mod-page">
      <section className="mod-hero">
        <div className="mod-hero-copy">
          <span className="eyebrow"><Sparkles size={12} /> Stage 3 · Plans become finished videos</span>
          <h1>Your village studio, <span className="grad-text">run by agents.</span></h1>
          <p>One message, one goal. The agent coordinator saves a complete scene plan to your project. Auto-edit fills a real multi-track timeline, then Toonova renders it in your browser: village locations, full-body characters with actions and lip sync, Bengali voices, captions, title card and music — exported as MP4/WebM with no watermark.</p>
          <div className="mod-hero-actions">
            <a href="#/app/clone" className="btn btn-primary btn-lg"><Copy size={17} /> Video Clone <ArrowRight size={16} /></a>
            <a href="#/app/agentics" className="btn btn-secondary btn-lg"><Bot size={17} /> Open Agentics</a>
            <a href="#/app/characters" className="btn btn-secondary btn-lg"><Users size={17} /> Meet the residents</a>
            <a href="#/studio" className="btn btn-secondary btn-lg"><Clapperboard size={17} /> Studio Editor</a>
          </div>
          <div className="mod-hero-chips">
            <span className="mod-chip is-mint"><Check size={12} /> No API key needed</span>
            <span className="mod-chip"><ShieldCheck size={12} /> Saved in this browser</span>
            <span className="mod-chip">{VILLAGE_STYLE.nameBn}</span>
          </div>
        </div>
        <div className="mod-hero-art">
          <div className="mod-hero-cast">
            {cast.map((r) => (
              <a key={r.id} href="#/app/characters" className="mod-hero-face" title={`${r.name} · ${r.role}`}>
                <VillageAvatar resident={r} size={64} />
                <span>{r.name.split(' ')[0]}</span>
              </a>
            ))}
          </div>
          <div className="mod-hero-caption">A few of the 100 permanent village residents · flat colour, thick outlines, original characters</div>
        </div>
      </section>

      <div className="mod-stat-row">
        <div className="mod-card mod-stat"><b>{world.residents.length}</b><span>village residents{added ? ` (${added} added)` : ''}</span></div>
        <div className="mod-card mod-stat"><b>{world.locations.length}</b><span>village locations</span></div>
        <div className="mod-card mod-stat"><b>{AGENT_ROLE_COUNT}</b><span>agent roles in 10 categories</span></div>
        <div className="mod-card mod-stat"><b>{FREE_MODELS.length}</b><span>free models in the pool</span></div>
        <div className="mod-card mod-stat"><b>{plans.length}</b><span>saved scene plans</span></div>
      </div>

      <section className="mod-section">
        <div className="mod-section-head">
          <h2>Modules</h2>
          <p>Every module shares the same village world and the same free model pool.</p>
        </div>
        <div className="quick-grid">
          {QUICK_LINKS.map((q) => {
            const Icon = q.icon;
            return (
              <a key={q.href} href={q.href} className={`mod-card quick-card is-${q.tone}`}>
                <span className="quick-icon"><Icon size={18} /></span>
                <b>{q.title}</b>
                <span>{q.text}</span>
                <ArrowRight size={15} className="quick-arrow" />
              </a>
            );
          })}
        </div>
      </section>

      <div className="mod-two-col">
        <section className="mod-card home-latest">
          <div className="mod-section-head">
            <h2>Latest saved plan</h2>
            <p>Plans are saved on your Studio projects.</p>
          </div>
          {latest ? (
            <>
              <h3>{latest.plan.title}</h3>
              <p>{latest.plan.logline}</p>
              <div className="plan-chips">
                <span className="mod-chip is-mint"><Check size={12} /> {latest.project.name}</span>
                <span className="mod-chip">{latest.plan.scenes.length} scenes · {latest.plan.totalDuration.toFixed(1)}s</span>
                <span className="mod-chip">{latest.plan.source === 'local-draft' ? 'Local draft' : 'Agent run'}</span>
              </div>
              <ol className="home-scene-list">
                {latest.plan.scenes.slice(0, 4).map((s) => <li key={s.id}><b>{s.index}. {s.title}</b><span>{s.locationNameBn} · {s.emotion}</span></li>)}
              </ol>
              <div className="gen-actions">
                <button type="button" className="btn btn-primary" onClick={() => { setActiveProjectId(latest.project.id); window.location.hash = '#/app/agentics'; }}><Bot size={15} /> Open in Agentics</button>
                <button type="button" className="btn btn-secondary" onClick={() => { setActiveProjectId(latest.project.id); window.location.hash = '#/studio'; }}><Film size={15} /> Open in Studio</button>
                <a href="#/app/agentics/video-editing" className="btn btn-secondary"><Scissors size={15} /> Auto-edit</a>
              </div>
            </>
          ) : (
            <>
              <h3>No scene plan yet</h3>
              <p>Open Agentics, type one instruction, and the coordinator will build and save a full storyboard plan here.</p>
              <a href="#/app/agentics" className="btn btn-primary"><Bot size={15} /> Create the first plan</a>
            </>
          )}
        </section>

        <section className="mod-card home-next">
          <div className="mod-section-head">
            <h2>What comes next</h2>
            <p>Stage 3 renders saved plans to finished video. These parts are for later stages.</p>
          </div>
          <ul className="next-list">
            <li><b>Photo auto-rig</b><span>Use the saved photo reference to build animation parts automatically.</span></li>
            <li><b>Deeper video understanding</b><span>Read faces, objects and speech from reference videos, not only timings and colours.</span></li>
            <li><b>Natural recorded Bengali voices</b><span>Record a neural Bengali TTS or clone a saved voice; today exports use synthetic cartoon voices when free HTTP TTS is blocked.</span></li>
            <li><b>Long videos &amp; cloud render</b><span>Background rendering and longer timelines beyond real-time browser recording.</span></li>
          </ul>
          <a href="#/app/settings" className="mod-inline-link"><KeyRound size={14} /> Model keys & free pool settings <ArrowRight size={14} /></a>
        </section>
      </div>
    </div>
  );
}

/* --------------------------------- Settings -------------------------------- */

const PROVIDER_LABEL: Record<FreeProvider, string> = {
  kilo: 'Kilo Gateway',
  ovh: 'OVHcloud',
  pollinations: 'Pollinations',
};

export function SettingsPage() {
  const settings = usePoolSettings();
  const [keyInput, setKeyInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [checkingAll, setCheckingAll] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testLog, setTestLog] = useState('');
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const addKey = async () => {
    setError(null);
    setNotice(null);
    const clean = keyInput.trim();
    if (clean.length < 12) {
      setError('Paste a full Gemini API key first.');
      return;
    }
    const record = addGeminiKey(clean, labelInput);
    if (!record) {
      setError('That key looks too short. Paste the full key from Google AI Studio.');
      return;
    }
    setKeyInput('');
    setLabelInput('');
    setBusyId(record.id);
    setNotice('Key saved in this browser. Checking it with Gemini…');
    const checked = await checkGeminiKey(record.id);
    setBusyId(null);
    setNotice(checked?.status === 'green' ? 'Key works. Gemini can answer.' : 'Key saved, but Gemini did not accept it. See the red status below.');
  };

  const checkOne = async (id: string) => {
    setBusyId(id);
    setError(null);
    await checkGeminiKey(id);
    setBusyId(null);
  };

  const checkAll = async () => {
    if (!settings.geminiKeys.length) {
      setNotice('No Gemini keys to check. The app works without keys.');
      return;
    }
    setCheckingAll(true);
    setError(null);
    await checkAllGeminiKeys();
    setCheckingAll(false);
    setNotice('All Gemini keys checked.');
  };

  const removeKey = (id: string) => {
    removeGeminiKey(id);
    setNotice('Key removed from this browser.');
  };

  const runPoolTest = async () => {
    setTesting(true);
    setTestResult(null);
    setTestLog('Starting free pool test…');
    try {
      const res = await testFreePool((ev) => setTestLog(ev.message));
      setTestResult({ ok: true, text: `Free pool works. ${res.by} answered in ${(res.ms / 1000).toFixed(1)}s.` });
    } catch (err) {
      if (err instanceof AllModelsFailedError) setTestResult({ ok: false, text: err.honestBn });
      else setTestResult({ ok: false, text: err instanceof Error ? err.message : 'The free pool test failed.' });
    } finally {
      setTesting(false);
    }
  };

  const providers: FreeProvider[] = ['kilo', 'ovh', 'pollinations'];

  return (
    <div className="mod-page">
      <header className="mod-page-head">
        <span className="eyebrow"><KeyRound size={12} /> Model pool & keys</span>
        <h1>Model Keys & Pool</h1>
        <p>Toonova works with no key, token or environment variable. The free pool rotates automatically. Add Gemini keys only if you want extra capacity; keys stay in this browser.</p>
      </header>

      {notice && <div className="mod-notice" role="status"><Check size={14} /> {notice}</div>}
      {error && <div className="mod-error" role="alert"><div className="mod-error-head"><AlertTriangle size={17} /><b>Key not added</b></div><p>{error}</p></div>}

      <div className="mod-two-col">
        <section className="mod-card pool-card">
          <div className="mod-section-head">
            <h2>Free model pool</h2>
            <p>{POOL_ORDER_NOTE}</p>
          </div>
          <div className="pool-test">
            <button type="button" className="btn btn-primary" onClick={() => void runPoolTest()} disabled={testing}>
              {testing ? <Loader2 size={15} className="spin" /> : <Play size={15} />} {testing ? 'Testing free pool…' : 'Test free pool (no key)'}
            </button>
            {testLog && <span className="pool-test-log">{testLog}</span>}
          </div>
          {testResult && (
            <div className={`pool-test-result ${testResult.ok ? 'is-ok' : 'is-bad'}`} lang={testResult.ok ? undefined : 'bn'}>
              {testResult.ok ? <Check size={15} /> : <AlertTriangle size={15} />} {testResult.text}
            </div>
          )}
          {providers.map((p) => (
            <div key={p} className="pool-group">
              <h4>{PROVIDER_LABEL[p]} <small>{FREE_MODELS.filter((m) => m.provider === p).length} models · no key</small></h4>
              <div className="pool-models">
                {FREE_MODELS.filter((m) => m.provider === p).map((m) => (
                  <span key={m.id} className="pool-model" title={m.model}>{m.label}</span>
                ))}
              </div>
            </div>
          ))}
          <p className="mod-fine">If one model is busy or rate-limited, the pool moves to the next model. If all models fail, it waits with backoff, tries again, and then shows an honest Bengali message. One limit never stops the whole job.</p>
        </section>

        <section className="mod-card keys-card">
          <div className="mod-section-head">
            <h2>Gemini keys <small>optional</small></h2>
            <p>Each key tries each Gemini model in order. When a model limit is reached, it goes to the next model, then the next key, then back to the free pool.</p>
          </div>
          <div className="key-add">
            <label className="mod-field">
              <span>Gemini API key</span>
              <div className="key-input-row">
                <input type={showKey ? 'text' : 'password'} value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="AIza…" autoComplete="off" spellCheck={false} aria-label="Gemini API key" />
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => setShowKey((v) => !v)}>{showKey ? 'Hide' : 'Show'}</button>
              </div>
            </label>
            <label className="mod-field">
              <span>Label (optional)</span>
              <input value={labelInput} onChange={(e) => setLabelInput(e.target.value)} placeholder="e.g. Personal key 1" maxLength={32} />
            </label>
            <button type="button" className="btn btn-primary btn-full" onClick={() => void addKey()} disabled={busyId !== null}><Plus size={15} /> Add key & check status</button>
            <p className="mod-fine">Keys are saved only in this browser's local storage. They are sent only to Google Gemini when a free model is busy. <a href={GEMINI_CONSOLE_URL} target="_blank" rel="noreferrer noopener" className="mod-inline-link">Get a Gemini key <ArrowRight size={12} /></a></p>
          </div>
          <div className="key-list-head">
            <h4>Your keys ({settings.geminiKeys.length})</h4>
            <button type="button" className="btn btn-xs btn-secondary" onClick={() => void checkAll()} disabled={checkingAll || busyId !== null}>{checkingAll ? <Loader2 size={12} className="spin" /> : <ShieldCheck size={12} />} Check all</button>
          </div>
          {settings.geminiKeys.length === 0 ? (
            <div className="key-empty">
              <span className="mod-chip is-mint"><Check size={12} /> No keys needed</span>
              <p>No Gemini keys added. The app works with the free pool only. You can add keys later if you want more capacity.</p>
            </div>
          ) : (
            <div className="key-list">
              {settings.geminiKeys.map((k) => (
                <div key={k.id} className={`key-item is-${k.status}`}>
                  <span className={`key-dot is-${k.status}`} aria-hidden="true" />
                  <div className="key-info">
                    <b>{k.label || 'Gemini key'} <code>{maskKey(k.key)}</code></b>
                    <span className={`key-status is-${k.status}`}>
                      {busyId === k.id ? 'Checking…' : k.status === 'green' ? 'Green · working' : k.status === 'red' ? 'Red · not working' : 'Not checked yet'}
                    </span>
                    <small>{k.message}{k.checkedAt ? ` · checked ${new Date(k.checkedAt).toLocaleTimeString()}` : ''}</small>
                  </div>
                  <div className="key-actions">
                    <button type="button" className="btn btn-xs btn-secondary" onClick={() => void checkOne(k.id)} disabled={busyId !== null}>{busyId === k.id ? <Loader2 size={12} className="spin" /> : <ShieldCheck size={12} />} Check</button>
                    <button type="button" className="icon-btn icon-btn-sm" onClick={() => removeKey(k.id)} aria-label={`Remove ${k.label || 'Gemini key'}`} title="Remove key"><Trash2 size={13} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="mod-fine">Gemini models tried per key: {GEMINI_MODELS.join(', ')}.</p>
        </section>
      </div>
    </div>
  );
}

/* ------------------------------- Video To Video ----------------------------- */

export function VideoToVideoPage() {
  const projects = useProjects();
  const initialProject = projects.find((p) => p.id === loadCurrentProjectId()) ?? projects[0];
  const [projectId, setProjectId] = useState(initialProject?.id || '');
  const project = projects.find((p) => p.id === projectId) ?? projects[0];
  const [mode, setMode] = useState<'upload' | 'url'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [running, setRunning] = useState(false);
  const [stepMsg, setStepMsg] = useState('');
  const [analysis, setAnalysis] = useState<VideoAnalysis | null>(null);
  const [analysisNote, setAnalysisNote] = useState('');
  const [progress, setProgress] = useState<PlanRunProgress | null>(null);
  const [plan, setPlan] = useState<ScenePlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [doc, setDoc] = useState<TimelineDoc | null>(null);
  const [stageMsg, setStageMsg] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<GeneratePlanInput | null>(null);
  const world = useWorld();
  const player = useTimelinePlayer(doc, world.residents);

  const run = async (useLocal = false) => {
    setError(null);
    setNotice(null);
    setProgress(null);
    setDoc(null);
    let input = useLocal ? pendingRef.current : null;
    if (!useLocal) {
      setPlan(null);
      setAnalysis(null);
      setAnalysisNote('');
      pendingRef.current = null;
      if (mode === 'upload' && !file) {
        setError('Choose a video file first, or switch to Video URL.');
        return;
      }
      if (mode === 'url' && !url.trim()) {
        setError('Paste a video link first, or switch to Upload video.');
        return;
      }
      setRunning(true);
      try {
        let timings: GeneratePlanInput['timings'];
        let reference: NonNullable<GeneratePlanInput['reference']>;
        let instruction: string;
        let source: GeneratePlanInput['source'];
        if (mode === 'upload' && file) {
          setStepMsg('Reading video metadata and sampling frames in your browser…');
          const a = await analyzeVideoFile(file, { onProgress: setStepMsg });
          setAnalysis(a);
          timings = segmentsToTimings(a.segments);
          reference = {
            kind: 'upload',
            label: file.name,
            duration: a.duration,
            analyzed: true,
            note: `Browser analysis read ${a.sampled} sampled frames: timings, shot changes, colours, shot-size estimate, motion and speech-likely audio levels. It cannot transcribe words or identify faces and objects.`,
          };
          instruction = `${note.trim() || 'Make an original village cartoon story plan inspired by this reference video.'} Reference video: ${file.name}, ${a.duration.toFixed(1)}s, ${a.segments.length} detected segments. ${referenceDetail(a)} Keep the story original and in the permanent village style.`;
          source = 'video-analysis';
          setAnalysisNote(reference.note || '');
        } else {
          setStepMsg('Trying to read the video link in your browser…');
          const res = await analyzeVideoUrl(url.trim(), { onProgress: setStepMsg });
          setAnalysisNote(res.note);
          if (res.analysis) {
            const a = res.analysis;
            setAnalysis(a);
            timings = segmentsToTimings(a.segments);
              reference = {
              kind: 'url',
              label: url.trim(),
              duration: a.duration,
              analyzed: true,
              note: `${res.note} Browser analysis reads timings, shot changes, colours, shot-size estimate, motion and speech-likely audio levels; it cannot transcribe words or identify faces and objects.`,
            };
            instruction = `${note.trim() || 'Make an original village cartoon story plan inspired by this reference video.'} Reference link: ${url.trim()}, ${a.duration.toFixed(1)}s, ${a.segments.length} detected segments. ${referenceDetail(a)} Keep the story original and in the permanent village style.`;
            source = 'video-analysis';
          } else {
            reference = { kind: 'url', label: url.trim(), analyzed: false, note: res.note };
            instruction = `${note.trim() || 'Make an original village cartoon story plan inspired by this reference link.'} Reference link: ${url.trim()}. ${res.note} Do not claim the video was watched. Build an original village story plan from the note and link.`;
            source = 'video-url';
          }
        }
        input = {
          module: 'video-to-video',
          instruction,
          sceneCount: timings?.length ?? 'auto',
          projectId: project?.id || projects[0]?.id || '',
          projectName: project?.name || 'Village story project',
          reference,
          timings,
          source,
          onProgress: (p) => setProgress(p),
        };
        pendingRef.current = input;
      } catch (err) {
        setRunning(false);
        setStepMsg('');
        setError(err instanceof Error ? err.message : 'Could not read this video.');
        return;
      }
    }
    if (!input) {
      setRunning(false);
      return;
    }
    setRunning(true);
    setStepMsg('');
    try {
      let result: ScenePlan;
      if (useLocal) {
        result = makeLocalPlan(input);
        setProgress({ phase: 'done', message: 'Local draft plan ready.', roles: result.agentsUsed, logs: [] });
      } else {
        result = await generateScenePlan(input);
      }
      const saved = savePlanToProject(result, input.projectId);
      const finalPlan = saved.project.plan || result;
      setPlan(finalPlan);
      const savedMsg = useLocal ? 'Local draft saved with the detected timings. It is marked as made without AI.' : `Scene plan saved to project “${saved.project.name}”.`;
      // Stage 4 clone pipeline continues straight into voices → auto-edit → preview → render.
      setStageMsg('Fetching real Bengali voices for every line (cached after the first time)…');
      const prime = await primeVoicesForPlan(finalPlan);
      setStageMsg('Auto-editing the timeline: scene clips, voice, captions, music and SFX…');
      const built = buildAutoEditTimeline(finalPlan, { editPlan: finalPlan.editPlan || null });
      built.projectId = saved.project.id;
      saveTimeline(built);
      setDoc(built);
      setStageMsg('');
      setNotice(`${savedMsg} Clone pipeline finished: ${built.clips.filter((c) => c.kind === 'scene').length} scene clips, ${built.clips.filter((c) => c.track === 'voice').length} voice lines (${prime.real}/${prime.total} real Bengali TTS${prime.cached ? `, ${prime.cached} from cache` : ''}${prime.synth ? `, ${prime.synth} synthetic fallback` : ''}) and ${built.clips.filter((c) => c.kind === 'text').length} captions. Preview it below, then render and export at 30 fps.`);
    } catch (err) {
      setStageMsg('');
      if (err instanceof AllModelsFailedError) setError(err.honestBn);
      else setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="mod-page">
      <header className="mod-page-head">
        <span className="eyebrow"><Video size={12} /> Reference video → village plan → auto-edit → render</span>
        <h1>Video To Video</h1>
        <p>Give a reference video file or link. The browser analyses it — scene cuts and timings, shot-size estimate, motion, colours and speech-likely audio — then the agent engine builds an original village-cartoon scene plan with your own characters and village. After the plan is saved, the clone pipeline runs on this page: real Bengali voices → auto-edit timeline → preview → 30 fps export.</p>
      </header>

      <section className="mod-card honest-card">
        <h3><AlertTriangle size={16} /> What the browser analysis can and cannot do</h3>
        <ul>
          <li><b>Can do:</b> read duration and resolution, sample low-resolution frames, detect scene cuts by colour-histogram difference, and measure colours, brightness, shot size (a frame-detail heuristic), motion level (frame-to-frame pixel change) and speech-likely segments (voice-band audio energy + zero-crossing rate).</li>
          <li><b>Cannot do:</b> transcribe words (no speech-to-text engine is available in this browser) or identify faces, objects or the exact story. Shot size and speech are estimates and are labelled as such.</li>
          <li><b>Clone pipeline:</b> cuts + timings + shot sizes + motion + speech hints go into the agent instruction, so the new plan copies the reference's pacing and shot rhythm with your own residents and village. The result is auto-edited and rendered as a real MP4/WebM with real Bengali voices below.</li>
          <li><b>Links:</b> YouTube, TikTok, Facebook and Instagram pages cannot be opened by a browser. Upload the video file for analysis. For a blocked link, the agents still build an original plan from your note and link, and the plan says the video was not analysed.</li>
        </ul>
      </section>

      <section className="mod-card gen-card">
        <div className="mode-tabs" role="tablist" aria-label="Reference type">
          <button type="button" role="tab" aria-selected={mode === 'upload'} className={`mode-tab ${mode === 'upload' ? 'is-active' : ''}`} onClick={() => setMode('upload')} disabled={running}><Upload size={15} /> Upload video</button>
          <button type="button" role="tab" aria-selected={mode === 'url'} className={`mode-tab ${mode === 'url' ? 'is-active' : ''}`} onClick={() => setMode('url')} disabled={running}><Video size={15} /> Video URL</button>
        </div>
        <div className="gen-grid">
          <div className="gen-main">
            {mode === 'upload' ? (
              <>
                <div className={`photo-drop ${file ? 'has-photo' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) setFile(f); }}>
                  {file ? (
                    <>
                      <span className="mod-empty-icon"><Video size={22} /></span>
                      <b>{file.name}</b>
                      <small>{(file.size / (1024 * 1024)).toFixed(1)} MB · stays on this device · not uploaded</small>
                    </>
                  ) : (
                    <>
                      <span className="mod-empty-icon"><Upload size={22} /></span>
                      <b>Drop a video here or choose a file</b>
                      <small>MP4, WebM or MOV · up to 80 MB</small>
                    </>
                  )}
                </div>
                <input ref={inputRef} type="file" accept="video/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                <button type="button" className="btn btn-secondary btn-full" onClick={() => inputRef.current?.click()} disabled={running}><Upload size={14} /> {file ? 'Replace video' : 'Choose video file'}</button>
              </>
            ) : (
              <label className="mod-field">
                <span>Video URL (direct video file link works best)</span>
                <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/clip.mp4" disabled={running} aria-label="Video URL" />
              </label>
            )}
            <label className="mod-field">
              <span>Your note for the agents (optional)</span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} disabled={running} placeholder="Example: Make a warm village story about a family helping each other. Keep the same pacing as the reference." aria-label="Note for the agents" />
            </label>
          </div>
          <div className="gen-side">
            <label className="mod-field">
              <span>Save to project</span>
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={running}>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name || 'Untitled scene'}{p.plan ? ' · has plan' : ''}</option>)}
              </select>
            </label>
            <div className="gen-actions">
              <button type="button" className="btn btn-primary btn-full" onClick={() => void run(false)} disabled={running}>
                {running ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} {running ? 'Working…' : 'Extract plan with agents'}
              </button>
            </div>
            {stepMsg && <p className="mod-step"><Loader2 size={13} className="spin" /> {stepMsg}</p>}
            <p className="mod-fine">The browser analysis runs first. Then the coordinator picks roles and builds the village plan with the detected timings.</p>
          </div>
        </div>
      </section>

      {analysis && (
        <section className="mod-card analysis-card">
          <div className="mod-section-head">
            <h2>Browser video analysis</h2>
            <p>{analysis.method}</p>
          </div>
          <div className="plan-chips">
            <span className="mod-chip"><Film size={12} /> {analysis.duration.toFixed(1)}s</span>
            {analysis.width > 0 && <span className="mod-chip">{analysis.width} × {analysis.height}</span>}
            <span className="mod-chip">{analysis.sampled} frames sampled</span>
            <span className="mod-chip is-mint">{analysis.segments.length} detected segments</span>
            {analysis.motionLabel && <span className="mod-chip">Motion: {analysis.motionLabel}</span>}
            {analysis.audio && (
              <span className={`mod-chip ${analysis.audio.speechLikely ? 'is-mint' : ''}`}>
                Audio: {analysis.audio.present ? (analysis.audio.speechLikely ? `speech likely (${Math.round(analysis.audio.speechRatio * 100)}% voiced)` : 'no clear speech') : 'unreadable'}
              </span>
            )}
          </div>
          {analysis.palette && analysis.palette.length > 0 && (
            <div className="photo-palette" style={{ marginBottom: 10 }}>
              <span>Reference palette</span>
              <div className="sheet-swatches">{analysis.palette.map((c) => <span key={c} title={c} style={{ background: c }} />)}</div>
            </div>
          )}
          <div className="segment-list">
            {analysis.segments.map((s) => (
              <div key={s.index} className="segment-item">
                <span className="segment-swatch" style={{ background: s.color }} />
                <b>Scene {s.index}</b>
                <span>{s.start.toFixed(1)}s – {s.end.toFixed(1)}s</span>
                <span>{s.duration.toFixed(1)}s</span>
                {s.shotSizeBn && <span className="mod-chip">{s.shotSizeBn} · {s.shotSize} (est.)</span>}
                {s.motionLabel && <span className="mod-chip">motion: {s.motionLabel}</span>}
                {analysis.audio?.present && <span className={`mod-chip ${s.speechLikely ? 'is-mint' : ''}`}>{s.speechLikely ? 'speech likely' : 'quiet'}</span>}
                <span>{s.hueName} · brightness {Math.round(s.brightness * 100)}%</span>
              </div>
            ))}
          </div>
          {analysis.audio?.present && <p className="mod-fine">{analysis.audio.note}</p>}
        </section>
      )}
      {analysisNote && <div className="mod-notice is-warn" role="status"><AlertTriangle size={14} /> {analysisNote}</div>}
      {progress && <AgentRunPanel progress={progress} running={running} />}
      {error && (
        <div className="mod-error" role="alert">
          <div className="mod-error-head"><AlertTriangle size={17} /><b>The plan could not be finished</b></div>
          <p lang="bn">{error}</p>
          <div className="mod-error-actions">
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => void run(false)}><Sparkles size={14} /> Try again</button>
            {pendingRef.current && <button type="button" className="btn btn-sm btn-primary" onClick={() => void run(true)}><Wand2 size={14} /> Make a local draft with these timings (no AI)</button>}
          </div>
        </div>
      )}
      {notice && <div className="mod-notice" role="status"><Check size={14} /> {notice}</div>}
      {plan && (
        <PlanView
          plan={plan}
          onDownload={() => {
            const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
            const u = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = u;
            a.download = 'toonova-video-plan.json';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(u), 1500);
          }}
          onOpenStudio={() => { setActiveProjectId(plan.projectId); window.location.hash = '#/studio'; }}
        />
      )}
      {stageMsg && <p className="mod-step" role="status"><Loader2 size={13} className="spin" /> {stageMsg}</p>}
      {doc && (
        <>
          <section className="mod-card ed-preview-card">
            <div className="mod-section-head">
              <h2><Play size={17} /> Clone result: auto-edited timeline preview</h2>
              <p>Built from the new plan with your own residents and village, matching the reference timings and shot sizes. Play it to check acting, lip sync, captions, music and SFX. The timeline is saved with the project; you can also open it in the Multi-track Editor.</p>
            </div>
            <TimelinePreview doc={doc} residents={world.residents} player={player} />
            {doc.notes.length > 0 && (
              <details className="ed-notes" open>
                <summary>How this timeline was built</summary>
                <ul>{doc.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
              </details>
            )}
          </section>
          <TimelineExportBar doc={doc} residents={world.residents} onNote={(m) => setNotice(m)} />
        </>
      )}
      {!plan && !running && !error && (
        <div className="mod-empty">
          <span className="mod-empty-icon"><Video size={22} /></span>
          <h3>No reference analysed yet</h3>
          <p>Upload a short video or paste a direct video link, then press <b>Extract plan with agents</b>. You can also add a note so the agents know what kind of village story you want.</p>
        </div>
      )}
      {HONEST_ALL_FAILED_BN && null}
    </div>
  );
}
