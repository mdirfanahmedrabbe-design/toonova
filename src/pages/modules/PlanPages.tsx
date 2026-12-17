import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, Bot, Clapperboard, FileText, Loader2, Play, Scissors, Sparkles, Square, Wand2 } from 'lucide-react';
import type { EditPlan, PlanRunProgress, ScenePlan } from '../../lib/world/types';
import { AllModelsFailedError, CancelledError } from '../../lib/agents/pool';
import { generateEditPlan, generateScenePlan, makeLocalEditPlan, makeLocalPlan, type GeneratePlanInput } from '../../lib/agents/engine';
import { loadCurrentProjectId, savePlanToProject, setActiveProjectId, updateSavedPlan, useProjects } from '../../lib/world/store';
import { AgentRunPanel, EditPlanView, PlanView } from '../../components/modules/PlanView';

function slugify(s: string) {
  return String(s || 'toonova-plan').toLowerCase().replace(/[^a-z0-9\u0980-\u09FF]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'toonova-plan';
}

function downloadJson(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slugify(name)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function ErrorBox({ message, onRetry, onLocal, localLabel = 'Make a local draft plan (no AI)' }: { message: string; onRetry?: () => void; onLocal?: () => void; localLabel?: string }) {
  return (
    <div className="mod-error" role="alert">
      <div className="mod-error-head"><AlertTriangle size={17} /><b>The free models did not answer</b></div>
      <p lang="bn">{message}</p>
      <div className="mod-error-actions">
        {onRetry && <button type="button" className="btn btn-sm btn-secondary" onClick={onRetry}><Sparkles size={14} /> Try again</button>}
        {onLocal && <button type="button" className="btn btn-sm btn-primary" onClick={onLocal}><Wand2 size={14} /> {localLabel}</button>}
      </div>
    </div>
  );
}

function ProjectPicker({ projectId, onChange, disabled }: { projectId: string; onChange: (id: string) => void; disabled?: boolean }) {
  const projects = useProjects();
  return (
    <label className="mod-field">
      <span>Save to project</span>
      <select value={projectId} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>{p.name || 'Untitled scene'}{p.plan ? ' · has plan' : ''}</option>
        ))}
      </select>
    </label>
  );
}

/* ----------------------------- Shared plan runner --------------------------- */

interface PlanWorkspaceProps {
  module: ScenePlan['sourceModule'];
  title: string;
  subtitle: string;
  placeholder: string;
  samples: string[];
  hero?: boolean;
  extra?: ReactNode;
  note?: string;
}

export function PlanWorkspace({ module, title, subtitle, placeholder, samples, hero, extra, note }: PlanWorkspaceProps) {
  const projects = useProjects();
  const initialProject = projects.find((p) => p.id === loadCurrentProjectId()) ?? projects[0];
  const [projectId, setProjectId] = useState(initialProject?.id || '');
  const [instruction, setInstruction] = useState('');
  const [sceneCount, setSceneCount] = useState<'auto' | number>('auto');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<PlanRunProgress | null>(null);
  const [plan, setPlan] = useState<ScenePlan | null>(initialProject?.plan ?? null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const project = projects.find((p) => p.id === projectId) ?? projects[0];

  useEffect(() => {
    if (projects.length && !projects.some((p) => p.id === projectId)) {
      setProjectId(projects[0].id);
      setPlan(projects[0].plan ?? null);
    }
  }, [projects, projectId]);

  const changeProject = (id: string) => {
    setProjectId(id);
    const p = projects.find((x) => x.id === id);
    setPlan(p?.plan ?? null);
    setError(null);
    setNotice(null);
    setProgress(null);
  };

  const run = async (useLocal = false, override?: string) => {
    const text = (override ?? instruction).trim();
    if (!text) {
      setError('Write one instruction first. For example: “A village boy finds a lost calf near the pond before the rain.”');
      return;
    }
    if (override !== undefined) setInstruction(override);
    const pid = project?.id || projects[0]?.id || '';
    const pname = project?.name || 'Village story project';
    const input: GeneratePlanInput = {
      module,
      instruction: text,
      sceneCount,
      projectId: pid,
      projectName: pname,
      onProgress: (p) => setProgress(p),
    };
    setRunning(true);
    setError(null);
    setNotice(null);
    setProgress(null);
    try {
      let result: ScenePlan;
      if (useLocal) {
        result = makeLocalPlan(input);
        setProgress({ phase: 'done', message: 'Local draft plan ready.', roles: result.agentsUsed, logs: [] });
      } else {
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        result = await generateScenePlan({ ...input, signal: ctrl.signal });
      }
      const saved = savePlanToProject(result, pid);
      setPlan(saved.project.plan || result);
      setNotice(useLocal ? 'Local draft saved. It is clearly marked as made without AI.' : `Scene plan saved to project “${saved.project.name}”.`);
    } catch (err) {
      if (err instanceof AllModelsFailedError) setError(err.honestBn);
      else if (err instanceof CancelledError) setNotice('Run stopped. Your instruction is still here.');
      else setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const copyPlan = async () => {
    if (!plan) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(plan, null, 2));
      setNotice('Plan JSON copied to the clipboard.');
    } catch {
      setNotice('Clipboard is blocked in this browser. Use Download JSON instead.');
    }
  };

  return (
    <div className={`mod-page ${hero ? 'is-hero' : ''}`}>
      <header className="mod-page-head">
        <span className="eyebrow"><Bot size={12} /> {hero ? 'Agentics · one message, one goal' : 'Agent studio'}</span>
        <h1>{title}</h1>
        <p>{subtitle}</p>
        {note && <p className="mod-stage-note"><AlertTriangle size={14} /> {note}</p>}
      </header>

      {extra}

      <section className="mod-card gen-card">
        <div className="gen-grid">
          <div className="gen-main">
            <label className="mod-field">
              <span>Your instruction</span>
              <textarea
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder={placeholder}
                rows={hero ? 5 : 4}
                disabled={running}
                aria-label="Instruction for the agents"
              />
            </label>
            <div className="gen-samples">
              <span>Try:</span>
              {samples.map((s) => (
                <button key={s} type="button" className="sample-chip" onClick={() => setInstruction(s)} disabled={running}>{s}</button>
              ))}
            </div>
          </div>
          <div className="gen-side">
            <ProjectPicker projectId={projectId} onChange={changeProject} disabled={running} />
            <label className="mod-field">
              <span>Scenes</span>
              <select value={String(sceneCount)} onChange={(e) => setSceneCount(e.target.value === 'auto' ? 'auto' : Number(e.target.value))} disabled={running}>
                <option value="auto">Auto (from instruction)</option>
                <option value="4">4 scenes</option>
                <option value="6">6 scenes</option>
                <option value="8">8 scenes</option>
              </select>
            </label>
            <div className="gen-actions">
              {running ? (
                <button type="button" className="btn btn-secondary btn-full" onClick={() => abortRef.current?.abort()}><Square size={14} /> Stop run</button>
              ) : (
                <button type="button" className="btn btn-primary btn-full" onClick={() => void run(false)}><Play size={15} /> Run agent engine</button>
              )}
              <button type="button" className="btn btn-secondary btn-full" onClick={() => void run(true)} disabled={running} title="Make a plan locally without AI"><Wand2 size={14} /> Local draft (no AI)</button>
            </div>
            <p className="mod-fine">No API key needed. The pool rotates Kilo → OVHcloud → Pollinations → your Gemini keys. Stage 3: after the plan is saved, press <b>Render video</b> to auto-edit it into a timeline and export MP4/WebM.</p>
          </div>
        </div>
      </section>

      {progress && <AgentRunPanel progress={progress} running={running} />}
      {error && <ErrorBox message={error} onRetry={() => void run(false)} onLocal={() => void run(true)} />}
      {notice && <div className="mod-notice" role="status"><Sparkles size={14} /> {notice}</div>}

      {plan ? (
        <PlanView
          plan={plan}
          onCopy={() => void copyPlan()}
          onDownload={() => downloadJson(plan.title, plan)}
          onRegenerate={() => void run(false, plan.sourceInstruction)}
          regenerating={running}
          onOpenStudio={() => {
            setActiveProjectId(plan.projectId);
            window.location.hash = '#/studio';
          }}
          onRenderVideo={() => {
            setActiveProjectId(plan.projectId);
            window.location.hash = '#/app/agentics/video-editing';
          }}
        />
      ) : (
        !running && (
          <div className="mod-empty">
            <span className="mod-empty-icon"><Sparkles size={22} /></span>
            <h3>No scene plan in this project yet</h3>
            <p>Write one instruction above and press <b>Run agent engine</b>. The coordinator will pick roles, run them in parallel, and save the full storyboard plan here.</p>
          </div>
        )
      )}
    </div>
  );
}

export function AgenticsPage() {
  return (
    <PlanWorkspace
      module="agentics"
      hero
      title="Agentics"
      subtitle="One instruction. A coordinator picks the relevant roles from 100 village-cartoon agents, runs their subtasks in parallel with a small concurrency limit, then merges one complete scene plan. The plan is saved to your project."
      placeholder="Example: A village boy finds a lost calf near the pond before the rain. His family and neighbours help him search. Make a warm 6-scene village cartoon story with a gentle moral."
      samples={[
        'A village boy finds a lost calf near the pond before the rain',
        'বৃষ্টির দিনে টিনের বাড়ির ছাদ চুঁইয়ে পড়ে, পরিবার মিলে সমাধান খুঁজে বের করে',
        'A kind tea-stall owner helps a new student find the village school',
      ]}
      extra={
        <a href="#/app/agentics/video-editing" className="mod-link-card">
          <span className="mod-link-icon"><Scissors size={18} /></span>
          <span><b>Video Editing Automation</b><small>Sub-flow inside Agentics: turn a saved scene plan into an auto-edit decision list with cuts, trims, transitions and captions.</small></span>
          <ArrowRight size={17} />
        </a>
      }
    />
  );
}

export function StoryToVideoPage() {
  return (
    <PlanWorkspace
      module="story-to-video"
      title="Story To Video"
      subtitle="Paste a full story or a long idea. The agents cast residents from the 100-person village, choose locations, write Bengali dialogue and save a scene-by-scene plan to your project."
      placeholder="Paste your story here. Example: In a small Bangladeshi village, a family wakes up to find rain leaking through their tin roof on the day of Eid. The children are sad, but the neighbours arrive with bamboo and smiles. Together they fix the roof before the morning prayer."
      samples={[
        'A family fixes their leaking tin roof with help from neighbours on Eid morning',
        'একটি মেয়ে পুকুর ঘাটে হারানো ঘুড়ি খুঁজে পায়, আর গ্রামের বাচ্চারা মিলে সেটা উড়িয়ে আনন্দ করে',
        'An old storyteller teaches the village children a lesson about honesty at the tea stall',
      ]}
      note="Stage 3: this page saves the full storyboard plan. Press Render video on the plan to auto-edit it into a timeline and export a finished MP4/WebM."
    />
  );
}

export function TextToVideoPage() {
  return (
    <PlanWorkspace
      module="text-to-video"
      title="Text To Video"
      subtitle="Write a short text, topic or one-line idea. The agent engine expands it into a village-cartoon scene plan with locations, residents, dialogue, emotions and actions."
      placeholder="Example: A short village story about a lost football, a kind shopkeeper and a happy evening at the brick road."
      samples={[
        'A lost football and a kind shopkeeper',
        'ধানক্ষেতে কাকতাড়ুয়া বানিয়ে বাচ্চাদের মজার দিন',
        'A new student at the village school makes her first friend',
      ]}
      note="Stage 3: this page saves the full storyboard plan. Press Render video on the plan to auto-edit it into a timeline and export a finished MP4/WebM."
    />
  );
}

/* --------------------------- Video Editing Automation ----------------------- */

export { VideoEditingPage } from './VideoEditingPage';

export function PlanPagesFooterNote() {
  return <p className="mod-fine"><FileText size={12} /> All plans stay in this browser.</p>;
}
