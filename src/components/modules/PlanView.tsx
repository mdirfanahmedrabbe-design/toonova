import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Film,
  Loader2,
  MapPin,
  Scissors,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import type { AgentRunRole, EditPlan, PlanRunProgress, ScenePlan } from '../../lib/world/types';
import { LocationArt, VillageAvatar } from './VillageArt';
import { useWorld } from '../../lib/world/store';

function fmt(n: number) {
  const s = Math.max(0, Math.round(n));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function sourceLabel(plan: ScenePlan): string {
  if (plan.source === 'local-draft') return 'Local draft (no AI)';
  if (plan.source === 'video-analysis') return 'Video analysis + agents';
  if (plan.source === 'video-url') return 'Link note + agents';
  return 'Agent run';
}

export function AgentRunPanel({ progress, running }: { progress: PlanRunProgress | null; running: boolean }) {
  if (!progress) return null;
  const roles = progress.roles || [];
  return (
    <section className="mod-card run-panel" aria-live="polite">
      <div className="run-head">
        <div className="run-title">
          {running ? <Loader2 size={17} className="spin" /> : progress.phase === 'error' ? <AlertTriangle size={17} /> : <CheckCircle2 size={17} />}
          <h3>{running ? 'Agents at work' : progress.phase === 'error' ? 'Agent run stopped' : 'Agent run finished'}</h3>
        </div>
        {progress.modelUsed && <span className="mod-chip is-mint"><Sparkles size={12} /> {progress.modelUsed.split(' · ')[0]}</span>}
      </div>
      <p className="run-msg">{progress.message}</p>
      {roles.length > 0 && (
        <div className="run-roles">
          {roles.map((r) => (
            <div key={r.roleId} className={`run-role is-${r.status}`}>
              <span className="run-role-icon">
                {r.status === 'running' ? <Loader2 size={13} className="spin" /> : r.status === 'done' ? <Check size={13} /> : r.status === 'fallback' ? <AlertTriangle size={13} /> : r.status === 'failed' ? <XCircle size={13} /> : <Clock size={13} />}
              </span>
              <div>
                <strong>{r.name} <small>{r.nameBn}</small></strong>
                <span>{r.task}</span>
                {r.note && <em>{r.note}</em>}
              </div>
            </div>
          ))}
        </div>
      )}
      {progress.logs && progress.logs.length > 0 && (
        <details className="run-logs">
          <summary>Rotation log ({progress.logs.length})</summary>
          <div className="run-log-lines">
            {progress.logs.slice(-14).map((line, i) => <span key={i}>{line}</span>)}
          </div>
        </details>
      )}
    </section>
  );
}

export function PlanView({
  plan,
  onOpenStudio,
  onRenderVideo,
  onCopy,
  onDownload,
  onRegenerate,
  regenerating,
}: {
  plan: ScenePlan;
  onOpenStudio?: () => void;
  onRenderVideo?: () => void;
  onCopy?: () => void;
  onDownload?: () => void;
  onRegenerate?: () => void;
  regenerating?: boolean;
}) {
  const world = useWorld();
  const residentsById = new Map(world.residents.map((r) => [r.id, r]));
  return (
    <section className="plan-view">
      <div className="mod-card plan-head">
        <div className="plan-head-top">
          <div>
            <span className="eyebrow"><Sparkles size={12} /> Saved scene plan</span>
            <h2>{plan.title}</h2>
            <p className="plan-logline">{plan.logline}</p>
          </div>
          <div className="plan-actions">
            {onCopy && <button type="button" className="btn btn-sm btn-secondary" onClick={onCopy}><Copy size={14} /> Copy JSON</button>}
            {onDownload && <button type="button" className="btn btn-sm btn-secondary" onClick={onDownload}><Download size={14} /> Download JSON</button>}
            {onRegenerate && <button type="button" className="btn btn-sm btn-secondary" onClick={onRegenerate} disabled={regenerating}>{regenerating ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} Run again</button>}
            {onRenderVideo && <button type="button" className="btn btn-sm btn-primary" onClick={onRenderVideo}><Film size={14} /> Render video</button>}
            {onOpenStudio && <button type="button" className={`btn btn-sm ${onRenderVideo ? 'btn-secondary' : 'btn-primary'}`} onClick={onOpenStudio}><Film size={14} /> Open in Studio</button>}
          </div>
        </div>
        <div className="plan-chips">
          <span className="mod-chip is-mint"><Check size={12} /> Saved to project “{plan.projectName}”</span>
          <span className="mod-chip">{sourceLabel(plan)}</span>
          <span className="mod-chip">{plan.styleNameBn}</span>
          <span className="mod-chip"><Film size={12} /> {plan.scenes.length} scenes · {plan.totalDuration.toFixed(1)}s</span>
          <span className="mod-chip"><Users size={12} /> {plan.characterNames.length} characters</span>
          <span className="mod-chip"><MapPin size={12} /> {plan.locationNames.length} locations</span>
        </div>
        {plan.moral && <p className="plan-moral"><b>Moral:</b> {plan.moral}</p>}
        {plan.notes.length > 0 && (
          <ul className="plan-notes">
            {plan.notes.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        )}
        {plan.reference && (
          <div className="plan-ref">
            <b>Reference ({plan.reference.kind === 'upload' ? 'uploaded video' : 'link'}):</b> {plan.reference.label}
            {plan.reference.duration ? ` · ${plan.reference.duration.toFixed(1)}s` : ''} · {plan.reference.analyzed ? 'timings read in browser' : 'not analysed'}
            {plan.reference.note ? <span> — {plan.reference.note}</span> : null}
          </div>
        )}
        <div className="plan-cast">
          <div className="plan-cast-block">
            <h4><Users size={14} /> Characters in this plan</h4>
            <div className="plan-cast-list">
              {plan.characterIds.map((id) => {
                const r = residentsById.get(id);
                if (!r) return null;
                return (
                  <span key={id} className={`plan-cast-item ${plan.newResidentIds?.includes(id) ? 'is-new' : ''}`} title={`${r.name} · ${r.role} · ${r.homeName}`}>
                    <VillageAvatar resident={r} size={34} />
                    <span><b>{r.name}</b><small>{r.role}{plan.newResidentIds?.includes(id) ? ' · added by agents' : ''}</small></span>
                  </span>
                );
              })}
            </div>
          </div>
          <div className="plan-cast-block">
            <h4><MapPin size={14} /> Village locations</h4>
            <div className="plan-loc-list">
              {plan.locationIds.map((id) => {
                const loc = world.locations.find((l) => l.id === id);
                return (
                  <span key={id} className="plan-loc-item">
                    <LocationArt id={id} />
                    <span><b>{loc?.nameBn || id}</b><small>{loc?.name}</small></span>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
        <details className="plan-agents">
          <summary>Coordinator & {plan.agentsUsed.length} agent roles used</summary>
          <p>{plan.coordinatorNote}</p>
          <div className="plan-agent-chips">
            {plan.agentsUsed.map((r) => (
              <span key={r.roleId} className={`mod-chip ${r.status === 'done' ? 'is-mint' : r.status === 'fallback' ? 'is-yellow' : ''}`} title={r.note || r.model || ''}>
                {r.name} <small>{r.nameBn}</small>
              </span>
            ))}
          </div>
          {plan.modelUsed && <p className="plan-model">Models: {plan.modelUsed}</p>}
        </details>
      </div>

      <div className="plan-scenes">
        {plan.scenes.map((scene) => (
          <article key={scene.id} className="mod-card plan-scene">
            <div className="plan-scene-art">
              <LocationArt id={scene.locationId} />
              <span className="plan-scene-no">Scene {scene.index}</span>
            </div>
            <div className="plan-scene-body">
              <div className="plan-scene-head">
                <h3>{scene.title}</h3>
                <span className="mod-chip"><Clock size={12} /> {fmt(scene.start)}–{fmt(scene.start + scene.duration)} · {scene.duration.toFixed(1)}s</span>
              </div>
              <div className="plan-scene-meta">
                <span><MapPin size={12} /> {scene.locationNameBn} <small>({scene.locationName})</small></span>
                <span className="mod-chip is-violet">{scene.emotion}</span>
                <span className="mod-chip">{scene.shot}</span>
                <span className="mod-chip">{scene.camera}</span>
              </div>
              <p className="plan-scene-summary">{scene.summary}</p>
              {scene.narration && <p className="plan-narration"><b>Voice-over:</b> {scene.narration}</p>}
              {scene.dialogue.length > 0 && (
                <div className="plan-dialogue">
                  {scene.dialogue.map((d, i) => (
                    <div key={i} className="plan-line">
                      <b>{d.speaker}</b>
                      <span>{d.text}</span>
                      <em>{d.emotion}</em>
                    </div>
                  ))}
                </div>
              )}
              <div className="plan-scene-foot">
                <div className="plan-tags">
                  <span className="plan-tag-label">Characters</span>
                  {scene.characterNames.map((n) => <span key={n} className="mod-chip">{n}</span>)}
                </div>
                <div className="plan-tags">
                  <span className="plan-tag-label">Actions</span>
                  {scene.actions.map((a) => <span key={a} className="mod-chip is-yellow">{a}</span>)}
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function EditPlanView({ edit, planTitle }: { edit: EditPlan; planTitle?: string }) {
  return (
    <section className="mod-card edit-view">
      <div className="edit-head">
        <div>
          <span className="eyebrow"><Scissors size={12} /> Edit decision list</span>
          <h2>{edit.title}</h2>
          <p>{edit.summary}</p>
        </div>
        <div className="plan-chips">
          <span className="mod-chip is-mint"><Check size={12} /> Saved to project</span>
          <span className="mod-chip">{edit.source === 'local-draft' ? 'Local edit draft' : 'Agent edit plan'}</span>
          <span className="mod-chip">{edit.cuts.length} cuts · {edit.targetDuration.toFixed(1)}s</span>
        </div>
      </div>
      <p className="edit-note"><AlertTriangle size={14} /> This stage builds and saves the edit decision list (EDL). Final automatic assembly and rendering come in the next stage. You can already use these timings in the Studio editor.</p>
      <div className="edit-meta">
        <div><b>Pacing</b><span>{edit.pacing}</span></div>
        <div><b>Export targets</b><span>{edit.exportTargets.join(' · ')}</span></div>
        {planTitle && <div><b>Source plan</b><span>{planTitle}</span></div>}
      </div>
      <div className="edit-table-wrap">
        <table className="edit-table">
          <thead>
            <tr><th>#</th><th>Scene</th><th>In</th><th>Out</th><th>Length</th><th>Transition</th><th>Audio cue</th><th>Note</th></tr>
          </thead>
          <tbody>
            {edit.cuts.map((c) => (
              <tr key={c.id}>
                <td>{c.sceneIndex}</td>
                <td><b>{c.title}</b>{c.caption && <small>Caption: {c.caption}</small>}</td>
                <td>{c.inPoint.toFixed(2)}s</td>
                <td>{c.outPoint.toFixed(2)}s</td>
                <td>{c.duration.toFixed(2)}s</td>
                <td>{c.transition}</td>
                <td>{c.audioCue || '—'}</td>
                <td>{c.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="edit-cols">
        <div>
          <h4>Music cues</h4>
          {edit.musicCues.length ? edit.musicCues.map((m, i) => <p key={i}><b>{fmt(m.at)}</b> {m.cue}</p>) : <p>No music cues. Dialogue and natural ambience only.</p>}
        </div>
        <div>
          <h4>Captions</h4>
          {edit.captions.length ? edit.captions.map((c, i) => <p key={i}><b>{fmt(c.at)}</b> {c.text}</p>) : <p>No captions in this edit. Ask for captions in the edit instruction to add them.</p>}
        </div>
        <div>
          <h4>Editing agents</h4>
          <div className="plan-agent-chips">
            {edit.agentsUsed.map((r) => <span key={r.roleId} className={`mod-chip ${r.status === 'done' ? 'is-mint' : 'is-yellow'}`}>{r.name}</span>)}
          </div>
          <p className="plan-model">Models: {edit.modelUsed}</p>
        </div>
      </div>
    </section>
  );
}

export function roleStatusSummary(roles: AgentRunRole[]) {
  const done = roles.filter((r) => r.status === 'done').length;
  const fallback = roles.filter((r) => r.status === 'fallback').length;
  return { done, fallback };
}
