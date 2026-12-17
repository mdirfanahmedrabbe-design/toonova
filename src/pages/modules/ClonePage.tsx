import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Film,
  Link2,
  Loader2,
  Mic,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import type { PlanRunProgress, Resident, ScenePlan, VillageLocation } from '../../lib/world/types';
import { loadWorld, savePlanToProject, useProjects, useWorld } from '../../lib/world/store';
import { analyzeCloneFile, analyzeCloneUrl, type CloneAnalysis } from '../../lib/clone/analyze';
import { chooseCloneLocations, createCloneCast, makeLocalClonePlan, runCloneAgents, type ClonePlanContext } from '../../lib/clone/plan';
import { listenFromVideo, speechCaptureSupported } from '../../lib/clone/speech';
import { deleteCloneItem, listCloneItems, newCloneId, saveCloneItem, type CloneGalleryItem } from '../../lib/clone/gallery';
import { buildAutoEditTimeline, saveTimeline, type TimelineDoc } from '../../lib/video/timeline';
import { primeVoicesForPlan } from '../../lib/video/voice';
import { downloadExport, exportTimeline } from '../../lib/video/render';
import { AgentRunPanel } from '../../components/modules/PlanView';
import { LookSheet } from '../../components/modules/LookSheet';
import { TimelinePreview } from '../../components/editor/TimelinePreview';
import { useTimelinePlayer } from '../../components/editor/useTimelinePlayer';
import { LocationThumb } from '../../components/VillageLocationCanvas';

function fmtSec(n: number) {
  const s = Math.max(0, Number(n) || 0);
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

function fmtSize(bytes: number) {
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function GalleryCard({ item, onDelete }: { item: CloneGalleryItem; onDelete: (id: string) => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(item.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [item.blob]);
  return (
    <div className="clone-gallery-item">
      {url ? <video src={url} controls playsInline preload="metadata" className="clone-gallery-video" /> : <div className="clone-gallery-video" />}
      <div className="clone-gallery-meta">
        <strong>{item.title}</strong>
        <span>{new Date(item.createdAt).toLocaleString()} · {item.duration.toFixed(1)}s · {item.width}×{item.height} · {fmtSize(item.size)}</span>
        {(item.castNames?.length || item.locationNames?.length) ? (
          <span>নতুন চরিত্র: {item.castNames?.join(', ')} · পটভূমি: {item.locationNames?.join(', ')}</span>
        ) : null}
      </div>
      <div className="clone-gallery-actions">
        <a className="btn btn-ghost" href={url} download={`toonova-clone-${item.id}.${item.mime.includes('webm') ? 'webm' : 'mp4'}`}>
          <Download size={14} /> ডাউনলোড
        </a>
        <button type="button" className="btn btn-ghost" onClick={() => onDelete(item.id)}>
          <Trash2 size={14} /> মুছুন
        </button>
      </div>
    </div>
  );
}

export default function ClonePage({ mode = 'single' }: { mode?: 'single' | 'automation' }) {
  const world = useWorld();
  const projects = useProjects();
  const [url, setUrl] = useState('');
  const [userText, setUserText] = useState('');
  const [scriptName, setScriptName] = useState('');
  const [trimStart, setTrimStart] = useState('');
  const [trimEnd, setTrimEnd] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceKind, setSourceKind] = useState<'upload' | 'url' | null>(null);
  const [analysis, setAnalysis] = useState<CloneAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [watchMsg, setWatchMsg] = useState('');
  const [analyzeError, setAnalyzeError] = useState('');

  const [running, setRunning] = useState(false);
  const [stageMsg, setStageMsg] = useState('');
  const [progress, setProgress] = useState<PlanRunProgress | null>(null);
  const [planError, setPlanError] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [cast, setCast] = useState<Resident[]>([]);
  const [locations, setLocations] = useState<VillageLocation[]>([]);
  const [plan, setPlan] = useState<ScenePlan | null>(null);
  const [doc, setDoc] = useState<TimelineDoc | null>(null);

  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState('');
  const [exportProgress, setExportProgress] = useState(0);
  const [exported, setExported] = useState<{ filename: string; size: number; width: number; height: number; frames?: number; fps?: number; mode?: string; hasAudio?: boolean; notes: string[] } | null>(null);
  const [exportedUrl, setExportedUrl] = useState('');

  const [gallery, setGallery] = useState<CloneGalleryItem[]>([]);
  const [galleryMsg, setGalleryMsg] = useState('');

  const [speechOk] = useState(() => speechCaptureSupported());
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [speechMsg, setSpeechMsg] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const scriptRef = useRef<HTMLInputElement | null>(null);
  const analyzeAbort = useRef<AbortController | null>(null);

  // Batch automation mode state
  const [batchLinks, setBatchLinks] = useState('');
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchStatus, setBatchStatus] = useState<{ link: string; state: 'running' | 'done' | 'error'; msg: string }[]>([]);

  const player = useTimelinePlayer(doc, world.residents);

  const refreshGallery = useCallback(async () => {
    const items = await listCloneItems();
    setGallery(items);
  }, []);

  useEffect(() => {
    void refreshGallery();
  }, [refreshGallery]);

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      if (exportedUrl) URL.revokeObjectURL(exportedUrl);
      analyzeAbort.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setSourceFile = (file: File | null) => {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (!file) {
      setSourceUrl('');
      return;
    }
    setSourceUrl(URL.createObjectURL(file));
  };

  const runAnalyze = async () => {
    if (analyzing) return;
    setAnalyzeError('');
    setWatchMsg('');
    setError('');
    setNotice('');
    const rs = trimStart.trim() !== '' ? Number(trimStart) : undefined;
    const re = trimEnd.trim() !== '' ? Number(trimEnd) : undefined;
    analyzeAbort.current?.abort();
    const ctrl = new AbortController();
    analyzeAbort.current = ctrl;
    setAnalyzing(true);
    try {
      let res: CloneAnalysis;
      if (sourceUrl) {
        // Uploaded file: fetch the object URL back to a File-like Blob for the analyzer.
        setSourceKind('upload');
        const blob = await (await fetch(sourceUrl)).blob();
        const file = new File([blob], 'uploaded-video', { type: blob.type || 'video/mp4' });
        res = await analyzeCloneFile(file, { rangeStart: rs, rangeEnd: re, onProgress: setWatchMsg, signal: ctrl.signal });
      } else if (url.trim()) {
        setSourceKind('url');
        res = await analyzeCloneUrl(url, { rangeStart: rs, rangeEnd: re, onProgress: setWatchMsg, signal: ctrl.signal });
      } else {
        throw new Error('প্রথমে একটি সরাসরি ভিডিও লিংক (.mp4 / .webm) দিন, অথবা "ভিডিও আপলোড" বাটনে চাপ দিয়ে ফোন থেকে ভিডিও বেছে নিন। (Paste a direct video file link, or upload a video from your phone.)');
      }
      setAnalysis(res);
      setPlan(null);
      setDoc(null);
      setCast([]);
      setLocations([]);
      setExported(null);
      setWatchMsg(`Watched ${res.sampledFrames} frames · ${res.shots.length} shots found · ${res.duration.toFixed(1)}s · ${res.aspect}`);
    } catch (err) {
      if (!(err as { cancelled?: boolean })?.cancelled) {
        setAnalyzeError(err instanceof Error ? err.message : 'Video analysis failed.');
      }
      setWatchMsg('');
    } finally {
      setAnalyzing(false);
    }
  };

  const contextFor = (an: CloneAnalysis, castList: Resident[], locs: VillageLocation[], label: string, kind: 'upload' | 'url'): ClonePlanContext => ({
    analysis: an,
    cast: castList,
    locations: locs,
    userText,
    referenceLabel: label,
    referenceKind: kind,
    projectId: projects[0]?.id || 'clone',
    projectName: 'Video Clone',
  });

  const finishPlan = async (rawPlan: ScenePlan, opts: { exportNow: boolean; downloadNow: boolean; showInline: boolean }) => {
    setStageMsg('Saving the clone plan to your project…');
    let finalPlan = rawPlan;
    try {
      const saved = savePlanToProject(rawPlan);
      finalPlan = { ...rawPlan, projectId: saved.project.id };
    } catch {
      /* plan still usable without saving */
    }
    setPlan(finalPlan);
    setStageMsg('Fetching Bengali voices for every line (cached after the first time)…');
    const prime = await primeVoicesForPlan(finalPlan);
    setStageMsg('Auto-editing the clone: scene clips, village characters, 15 village backgrounds, voice, subtitles, music and SFX…');
    // No extra title card: total duration stays equal to the original video's trimmed length.
    const built = buildAutoEditTimeline(finalPlan, { includeMusic: true, includeSfx: true, includeCaptions: true, titleCard: false });
    built.projectId = finalPlan.projectId;
    built.name = `Clone · ${finalPlan.title}`;
    built.planId = finalPlan.id;
    built.planTitle = finalPlan.title;
    try { saveTimeline(built); } catch { /* storage full; preview still works */ }
    const residentNames = finalPlan.characterNames.join(', ');
    const locNames = finalPlan.locationNames.join(', ');
    if (opts.showInline) {
      setDoc(built);
      setStageMsg('');
      setNotice(`Clone plan ready: ${finalPlan.scenes.length} scenes in ${finalPlan.totalDuration.toFixed(1)}s (same shot timings as the original) · new characters: ${residentNames} · village places: ${locNames}. Voice lines: ${built.clips.filter((c) => c.track === 'voice').length} (${prime.real}/${prime.total} real Bengali TTS${prime.cached ? `, ${prime.cached} cached` : ''}${prime.synth ? `, ${prime.synth} synthetic fallback` : ''}) · ${built.clips.filter((c) => c.kind === 'text').length} burned subtitles. Preview below, then export MP4 (30 fps, no watermark).`);
      setTimeout(() => player.seek(0), 0);
    } else {
      setStageMsg('');
    }
    if (!opts.exportNow) return;
    const residentsMap = new Map(loadWorld().residents.map((r) => [r.id, r]));
    const res = await exportTimeline(built, residentsMap, { format: 'mp4', resolution: '720p' });
    if (opts.showInline) {
      if (exportedUrl) URL.revokeObjectURL(exportedUrl);
      setExportedUrl(URL.createObjectURL(res.blob));
      setExported({ filename: res.filename, size: res.blob.size, width: res.width, height: res.height, frames: res.frames, fps: res.fps, mode: res.mode, hasAudio: res.hasAudio, notes: res.notes });
    }
    if (opts.downloadNow) downloadExport(res.blob, res.filename);
    try {
      await saveCloneItem({
        id: newCloneId(),
        title: finalPlan.title,
        createdAt: Date.now(),
        duration: built.duration,
        width: res.width,
        height: res.height,
        mime: res.blob.type || 'video/mp4',
        size: res.blob.size,
        blob: res.blob,
        plan: finalPlan,
        castNames: finalPlan.characterNames,
        locationNames: finalPlan.locationNames,
        sourceLabel: finalPlan.reference?.label,
      });
      await refreshGallery();
    } catch (e) {
      setGalleryMsg(e instanceof Error ? `Gallery save failed (${e.message}). The MP4 was still downloaded.` : 'Gallery save failed. The MP4 was still downloaded.');
    }
  };

  const runPipeline = async (useLocal: boolean) => {
    if (running || !analysis) return;
    setRunning(true);
    setError('');
    setPlanError('');
    setNotice('');
    setExported(null);
    if (exportedUrl) { URL.revokeObjectURL(exportedUrl); setExportedUrl(''); }
    setExportedUrl('');
    setDoc(null);
    setPlan(null);
    try {
      setStageMsg('Creating NEW original village characters (clone cast) and choosing different village backgrounds…');
      const { cast: newCast, notice: castNotice } = createCloneCast(analysis);
      const { locations: locs } = chooseCloneLocations(analysis.shots);
      setCast(newCast);
      setLocations(locs);
      const ctx = contextFor(analysis, newCast, locs, analysis.sourceLabel, sourceKind || 'upload');
      let clonePlan: ScenePlan;
      if (useLocal) {
        setProgress({ phase: 'done', message: 'Offline clone planner: story written from the real shot list.', roles: [], logs: [] });
        clonePlan = makeLocalClonePlan(ctx);
      } else {
        setStageMsg('Agents are watching the shot list and writing the clone plan with the free model pool (rotating models automatically)…');
        const r = await runCloneAgents(ctx, (p) => setProgress(p));
        clonePlan = r.plan;
        if (!r.usedAgent) setPlanError(`All free AI models were busy or returned unusable text (${r.error || 'no answer'}). No problem — the clone plan was written offline from the real shot analysis.`);
      }
      setProgress(null);
      setNotice(castNotice);
      await finishPlan(clonePlan, { exportNow: false, downloadNow: false, showInline: true });
    } catch (err) {
      setProgress(null);
      setStageMsg('');
      setError(err instanceof Error ? err.message : 'The clone pipeline stopped. Please try again.');
    } finally {
      setRunning(false);
    }
  };

  const exportClone = async (format: 'mp4' | 'webm') => {
    if (!doc || exporting || !plan) return;
    setExporting(true);
    setError('');
    setExportProgress(0);
    setExportMsg('Starting 30 fps export…');
    player.pause();
    try {
      const residentsMap = new Map(loadWorld().residents.map((r) => [r.id, r]));
      const res = await exportTimeline(doc, residentsMap, {
        format,
        resolution: '720p',
        onProgress: (info) => {
          setExportProgress(info.progress);
          const pct = Math.round(info.progress * 100);
          setExportMsg(info.phase === 'prepare' ? 'Preparing frames and audio…' : info.phase === 'audio' ? `Building voice + music audio… ${pct}%` : info.phase === 'render' ? `Rendering 30 fps frames… ${pct}%` : `Finishing the ${format.toUpperCase()} file… ${pct}%`);
        },
      });
      downloadExport(res.blob, res.filename);
      if (exportedUrl) URL.revokeObjectURL(exportedUrl);
      setExportedUrl(URL.createObjectURL(res.blob));
      setExported({ filename: res.filename, size: res.blob.size, width: res.width, height: res.height, frames: res.frames, fps: res.fps, mode: res.mode, hasAudio: res.hasAudio, notes: res.notes });
      setExportMsg(`Export done and download started: ${res.filename} (${fmtSize(res.blob.size)}, ${res.width}×${res.height}${res.fps ? `, ${res.fps} fps` : ''}).`);
      try {
        await saveCloneItem({
          id: newCloneId(),
          title: plan.title,
          createdAt: Date.now(),
          duration: doc.duration,
          width: res.width,
          height: res.height,
          mime: res.blob.type || 'video/mp4',
          size: res.blob.size,
          blob: res.blob,
          plan,
          castNames: plan.characterNames,
          locationNames: plan.locationNames,
          sourceLabel: analysis?.sourceLabel,
        });
        await refreshGallery();
        setGalleryMsg('');
      } catch (e) {
        setGalleryMsg(e instanceof Error ? `Saved file, but the in-app gallery could not store it: ${e.message}` : 'Saved file, but the in-app gallery could not store it.');
      }
    } catch (err) {
      setExportMsg('');
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const resetAll = () => {
    player.pause();
    analyzeAbort.current?.abort();
    setUrl('');
    setUserText('');
    setScriptName('');
    setTrimStart('');
    setTrimEnd('');
    setSourceFile(null);
    setSourceKind(null);
    setAnalysis(null);
    setWatchMsg('');
    setAnalyzeError('');
    setPlan(null);
    setDoc(null);
    setCast([]);
    setLocations([]);
    setProgress(null);
    setStageMsg('');
    setNotice('');
    setError('');
    setPlanError('');
    setExported(null);
    setExportedUrl('');
    setExportMsg('');
    setSpeechMsg('');
    setInterim('');
    if (fileRef.current) fileRef.current.value = '';
    if (scriptRef.current) scriptRef.current.value = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onPickFile = (file: File | null) => {
    if (!file) return;
    if (!(file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv)$/i.test(file.name))) {
      setAnalyzeError('এটি ভিডিও ফাইল নয়। MP4 বা WebM ভিডিও বেছে নিন। (Choose a video file: MP4, WebM or MOV.)');
      return;
    }
    setUrl('');
    setAnalyzeError('');
    setAnalysis(null);
    setPlan(null);
    setDoc(null);
    setNotice('');
    setSourceFile(file);
  };

  const onPickScript = async (file: File | null) => {
    if (!file) return;
    try {
      const text = (await file.text()).slice(0, 8000);
      setUserText((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
      setScriptName(file.name);
    } catch {
      setAnalyzeError('Could not read the script file. Paste the text in the box instead.');
    }
  };

  const runSpeech = async () => {
    if (!videoRef.current || listening) return;
    setSpeechMsg('');
    setInterim('');
    setListening(true);
    try {
      const r = await listenFromVideo(videoRef.current, setInterim);
      setUserText((prev) => (prev.trim() ? `${prev.trim()}\n${r.text}` : r.text));
      setSpeechMsg(`${r.note} Captured ${r.text.split(/\s+/).filter(Boolean).length} words in ${r.seconds}s.`);
    } catch (err) {
      setSpeechMsg(err instanceof Error ? err.message : 'Speech capture failed.');
    } finally {
      setListening(false);
      setInterim('');
    }
  };

  const deleteGalleryItem = async (id: string) => {
    try {
      await deleteCloneItem(id);
      await refreshGallery();
    } catch (e) {
      setGalleryMsg(e instanceof Error ? e.message : 'Could not delete this clone.');
    }
  };

  const runBatch = async () => {
    if (batchRunning) return;
    const links = batchLinks.split(/\n+/).map((s) => s.trim()).filter(Boolean).slice(0, 4);
    if (!links.length) {
      setError('Batch mode needs at least one direct video file link (.mp4 / .webm) — one per line.');
      return;
    }
    setError('');
    setBatchRunning(true);
    setBatchStatus(links.map((link) => ({ link, state: 'running', msg: 'Waiting…' })));
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      const update = (state: 'running' | 'done' | 'error', msg: string) => setBatchStatus((prev) => prev.map((b, k) => (k === i ? { ...b, state, msg } : b)));
      try {
        update('running', 'Watching the video (frames, cuts, palettes)…');
        const an = await analyzeCloneUrl(link, {});
        const { cast: cst } = createCloneCast(an);
        const { locations: locs } = chooseCloneLocations(an.shots);
        const ctx = contextFor(an, cst, locs, link, 'url');
        update('running', `${an.shots.length} shots found. Writing the clone plan…`);
        const localPlan = makeLocalClonePlan(ctx);
        update('running', 'Rendering voices, 30 fps video and saving the MP4…');
        await finishPlan(localPlan, { exportNow: true, downloadNow: true, showInline: false });
        update('done', `Done: ${an.shots.length} shots, ${an.duration.toFixed(1)}s, new cast ${cst.map((c) => c.name).join(', ')}. MP4 downloaded and saved in the gallery.`);
      } catch (err) {
        update('error', err instanceof Error ? err.message : 'Failed.');
      }
    }
    setBatchRunning(false);
    await refreshGallery();
  };

  const analysisShots = analysis?.shots || [];
  const canAnalyze = !analyzing && (!!sourceUrl || !!url.trim());
  const residentsForPreview = useMemo(() => world.residents, [world.residents]);

  return (
    <div className="mod-page clone-page">
      <header className="mod-page-head">
        <span className="eyebrow"><Copy size={12} /> Video Clone · যেকোনো ভিডিও → নতুন ভিলেজ ক্লোন ভিডিও</span>
        <h1>Video Clone</h1>
        <p>
          যেকোনো ভিডিও দিন — এজেন্টরা ভিডিওটি দেখে একই গল্প, শট-গঠন ও সময় নিয়ে <strong>নতুন মৌলিক চরিত্র</strong> ও <strong>আলাদা গ্রামের পটভূমি</strong> দিয়ে নতুন ভিলেজ-স্টাইল ভিডিও বানায়। ওয়াচিং, প্ল্যান, ভয়েস ও রেন্ডার সব আপনার ফোনেই হয় — আনলিমিটেড, কোনো খরচ বা কোটা নেই। (Only the optional AI text step uses free models with daily limits and rotates them automatically.)
        </p>
        <p className="clone-honest-note">
          <AlertTriangle size={13} /> সৎ কথা: এটি মূল ভিডিওর ফ্রেম-পারফেক্ট কপি বা স্পিচ-টু-টেক্সট নয়। এটি একই শট-গঠন, সময় ও গল্পের ধারা নিয়ে নতুন করে আঁকা ভিলেজ কার্টুন ভিডিও — চরিত্র, জামার রং, নাম ও ব্যাকগ্রাউন্ড নতুন।
        </p>
      </header>

      {mode === 'automation' && (
        <section className="mod-card clone-card">
          <div className="mod-section-head">
            <h2><Sparkles size={16} /> Agentics → Video Clone Automation · ব্যাচ/অটো মোড</h2>
            <span className="mod-chip">Batch</span>
          </div>
          <p className="clone-help">একাধিক সরাসরি ভিডিও ফাইল লিংক (.mp4 / .webm) দিন — প্রতি লাইনে একটি (সর্বোচ্চ ৪টি)। অটো মোড প্রতিটি লিংক দেখে, নতুন চরিত্র ও ব্যাকগ্রাউন্ড বানিয়ে, অফলাইন প্ল্যান থেকে 30 fps MP4 বানিয়ে ডাউনলোড ও গ্যালারিতে সেভ করবে।</p>
          <textarea className="gen-input" rows={4} placeholder="https://example.com/video1.mp4&#10;https://example.com/video2.webm" value={batchLinks} onChange={(e) => setBatchLinks(e.target.value)} disabled={batchRunning} />
          <div className="clone-actions-row">
            <button type="button" className="btn btn-primary" onClick={() => void runBatch()} disabled={batchRunning}>
              {batchRunning ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} {batchRunning ? 'ব্যাচ চলছে…' : 'ব্যাচ চালাও (Run batch)'}
            </button>
          </div>
          {batchStatus.length > 0 && (
            <ul className="clone-batch-list">
              {batchStatus.map((b, i) => (
                <li key={i} className={`is-${b.state}`}>
                  {b.state === 'running' ? <Loader2 size={13} className="spin" /> : b.state === 'done' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                  <span className="clone-batch-link">{b.link}</span>
                  <span>{b.msg}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 1) INPUT */}
      <section className="mod-card clone-card">
        <div className="mod-section-head">
          <h2><Link2 size={16} /> ১) ভিডিও দিন · Input</h2>
          <span className="mod-chip">Link or upload</span>
        </div>
        <div className="clone-input-grid">
          <div className="clone-input-col">
            <label className="mod-label" htmlFor="clone-url">সরাসরি ভিডিও ফাইল লিংক (.mp4 / .webm) · Direct video file link</label>
            <input
              id="clone-url"
              className="gen-input"
              type="url"
              inputMode="url"
              placeholder="https://example.com/video.mp4"
              value={url}
              onChange={(e) => { setUrl(e.target.value); if (e.target.value.trim()) { setSourceFile(null); if (fileRef.current) fileRef.current.value = ''; } }}
              disabled={analyzing || running}
            />
            <p className="clone-help">YouTube / Facebook / TikTok পেজের লিংক কাজ করবে না — সেগুলো ব্রাউজার থেকে নামানো যায় না। সরাসরি ফাইল লিংক (.mp4 / .webm) দিন বা নিচের বাটনে ফাইল আপলোড করুন।</p>
          </div>
          <div className="clone-input-col clone-upload-col">
            <span className="mod-label">অথবা ফোন থেকে · Or from your phone</span>
            <input
              ref={fileRef}
              id="clone-file"
              type="file"
              accept="video/mp4,video/webm,video/quicktime,video/*"
              className="clone-file-input"
              onChange={(e) => onPickFile(e.target.files?.[0] || null)}
              disabled={analyzing || running}
            />
            <label htmlFor="clone-file" className={`clone-upload-btn${analyzing || running ? ' is-disabled' : ''}`}>
              <Upload size={22} />
              <span>ভিডিও আপলোড</span>
              <small>Upload video from gallery · MP4 / WebM / MOV</small>
            </label>
            {sourceUrl && (
              <span className="clone-file-picked"><CheckCircle2 size={13} /> ভিডিও বেছে নেওয়া হয়েছে — নিচে "ভিডিও দেখো" চাপুন। (Video selected — press Watch.)</span>
            )}
          </div>
        </div>

        <div className="clone-input-grid">
          <div className="clone-input-col">
            <label className="mod-label" htmlFor="clone-text">গল্প/সংলাপ (না দিলেও চলবে) · Story / dialogue (optional)</label>
            <textarea
              id="clone-text"
              className="gen-input"
              rows={3}
              placeholder="গল্প বা সংলাপ এখানে লিখুন বা পেস্ট করুন… না দিলে এজেন্টরা নিজেরাই গ্রামের গল্প লিখবে।"
              value={userText}
              onChange={(e) => setUserText(e.target.value)}
              disabled={running}
            />
            <div className="clone-actions-row">
              <input
                ref={scriptRef}
                id="clone-script"
                type="file"
                accept=".txt,.md,.srt,.vtt,.doc,text/plain"
                className="clone-file-input"
                onChange={(e) => void onPickScript(e.target.files?.[0] || null)}
                disabled={running}
              />
              <label htmlFor="clone-script" className="btn btn-ghost">
                <Upload size={14} />{gscriptLabel(scriptName)}
              </label>
              {speechOk && sourceUrl && (
                <button type="button" className="btn btn-ghost" onClick={() => void runSpeech()} disabled={listening || running}>
                  {listening ? <Loader2 size={14} className="spin" /> : <Mic size={14} />} {listening ? 'শুনছি… ভিডিও চালান' : 'শুনে নাও'}
                </button>
              )}
              {userText.trim() && (
                <button type="button" className="btn btn-ghost" onClick={() => setUserText('')} disabled={running}>
                  <Trash2 size={14} /> লেখা মুছুন
                </button>
              )}
            </div>
            {speechOk && sourceUrl && (
              <p className="clone-help">“শুনে নাও” ব্রাউজারের স্পিচ রিকগনিশন দিয়ে ভিডিও চলাকালীন ফোনের মাইকে শব্দ শুনে লেখা তুলে নেয় (সব ব্রাউজারে নয়, শব্দ ফোনের কাছে audible হতে হবে, লেখা আনুমানিক)। এটি ঐচ্ছিক — না চাইলে নিজে লিখুন বা খালি রাখুন।</p>
            )}
            {listening && <p className="clone-help">শোনা হচ্ছে…{interim ? ` “${interim}”` : ''}</p>}
            {speechMsg && <p className="clone-help">{speechMsg}</p>}
          </div>
          <div className="clone-input-col">
            <span className="mod-label"><Scissors size={13} /> ট্রিম রেঞ্জ (সেকেন্ড, ঐচ্ছিক) · Optional trim</span>
            <div className="clone-trim-row">
              <input className="gen-input" type="number" min={0} step={0.1} placeholder="শুরু · Start" value={trimStart} onChange={(e) => setTrimStart(e.target.value)} disabled={analyzing || running} />
              <span>→</span>
              <input className="gen-input" type="number" min={0} step={0.1} placeholder="শেষ · End" value={trimEnd} onChange={(e) => setTrimEnd(e.target.value)} disabled={analyzing || running} />
            </div>
            <p className="clone-help">ফাঁকা রাখলে পুরো ভিডিও দেখা হবে। ট্রিম করলে শুধু ওই অংশের শট ও সময় ক্লোন হবে।</p>
            <button type="button" className="btn btn-primary clone-watch-btn" onClick={() => void runAnalyze()} disabled={!canAnalyze || running}>
              {analyzing ? <Loader2 size={16} className="spin" /> : <Video size={16} />} {analyzing ? 'ভিডিও দেখা হচ্ছে…' : analysis ? 'আবার দেখো (Watch again)' : 'ভিডিও দেখো (Watch video)'}
            </button>
            {watchMsg && <p className="clone-status"><Loader2 size={13} className={analyzing ? 'spin' : 'hide'} /> {watchMsg}</p>}
            {analyzeError && <p className="clone-error"><AlertTriangle size={14} /> {analyzeError}</p>}
          </div>
        </div>
        {sourceUrl && (
          <div className="clone-source-wrap">
            <span className="mod-label">আপনার দেওয়া ভিডিও · Your source video (used for watching and optional speech capture)</span>
            <video ref={videoRef} src={sourceUrl} controls playsInline preload="metadata" className="clone-source-video" />
          </div>
        )}
      </section>

      {/* 2) WATCH */}
      <section className="mod-card clone-card">
        <div className="mod-section-head">
          <h2><Film size={16} /> ২) ভিডিও দেখা ও বিশ্লেষণ · Watch (on-device)</h2>
          {analysis && <span className="mod-chip is-mint"><CheckCircle2 size={12} /> {analysis.shots.length} shots · {analysis.duration.toFixed(1)}s · {analysis.aspect}</span>}
        </div>
        {!analysis && <p className="clone-help">এখনো কোনো ভিডিও দেখা হয়নি। উপরে লিংক বা ফাইল দিন, তারপর “ভিডিও দেখো” চাপুন। ব্রাউজার নিজেই ফ্রেম দেখে শট-কাট, সময়, রং, নড়াচড়া, মানুষ-সংখ্যার আনুমানিক হিসাব ও থাম্বনেইল বের করবে — কিছুই সার্ভারে যায় না।</p>}
        {analysis && (
          <>
            <div className="clone-stats">
              <span><strong>মোট দৈর্ঘ্য</strong> {analysis.duration.toFixed(2)}s ({fmtSec(analysis.duration)})</span>
              <span><strong>অনুপাত</strong> {analysis.aspect} ({analysis.width}×{analysis.height})</span>
              <span><strong>শট</strong> {analysis.shots.length}টি</span>
              <span><strong>নমুনা</strong> {analysis.sampledFrames} ফ্রেম @ {analysis.fps} fps (সর্বোচ্চ 4 fps)</span>
              <span><strong>নড়াচড়া</strong> {analysis.motionLabel}</span>
            </div>
            {analysis.rangeStart > 0.05 || analysis.rangeEnd < analysis.duration + analysis.rangeStart - 0.05 ? (
              <p className="clone-help">ট্রিম: {analysis.rangeStart.toFixed(1)}s → {analysis.rangeEnd.toFixed(1)}s ধরে বিশ্লেষণ করা হয়েছে (সময় ০ থেকে গণনা)।</p>
            ) : null}
            <div className="clone-strip" aria-label="Detected shot timeline">
              {analysis.shots.map((s) => (
                <div key={s.index} className="clone-shot" style={{ flexGrow: Math.max(1, s.duration), flexBasis: `${Math.max(64, Math.min(240, s.duration * 70))}px` }}>
                  {s.thumbs[0] ? <img src={s.thumbs[0]} alt={`Shot ${s.index}`} loading="lazy" /> : <div className="clone-shot-noimg">no image</div>}
                  <div className="clone-shot-info">
                    <strong>শট {s.index} · {s.duration.toFixed(1)}s</strong>
                    <span>{s.start.toFixed(1)}s → {s.end.toFixed(1)}s</span>
                    <span className="clone-shot-swatches">
                      {s.palette.map((c) => <i key={c} style={{ background: c }} title={c} />)}
                    </span>
                    <span>{s.hueName} · উজ্জ্বলতা {Math.round(s.brightness * 100)}%</span>
                    <span>{s.motionLabel} · মানুষ ~{s.people} · {s.shotSize === 'close-up' ? 'কাছের' : s.shotSize === 'wide' ? 'দূরের' : 'মাঝারি'} শট</span>
                  </div>
                </div>
              ))}
            </div>
            {analysis.shots.some((s) => s.thumbs.length > 1) && (
              <details className="clone-details">
                <summary>প্রতি শটের কীফ্রেম থাম্বনেইল দেখুন ({analysis.shots.reduce((n, s) => n + s.thumbs.length, 0)}টি)</summary>
                <div className="clone-thumbs-grid">
                  {analysis.shots.flatMap((s) => s.thumbs.map((t, k) => (
                    <figure key={`${s.index}-${k}`}>
                      <img src={t} alt={`Shot ${s.index} keyframe ${k + 1}`} loading="lazy" />
                      <figcaption>শট {s.index} · কীফ্রেম {k + 1}</figcaption>
                    </figure>
                  )))}
                </div>
              </details>
            )}
            <p className="clone-help">{analysis.method}</p>
            <div className="clone-actions-row">
              <button type="button" className="btn btn-primary" onClick={() => void runPipeline(false)} disabled={running || analyzing}>
                {running ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />} {running ? 'এজেন্টরা কাজ করছে…' : 'এজেন্ট দিয়ে ক্লোন বানাও (Clone with agents)'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => void runPipeline(true)} disabled={running || analyzing}>
                <Sparkles size={16} /> অফলাইন প্ল্যান (AI ছাড়া, সবসময় কাজ করে)
              </button>
            </div>
            <p className="clone-help">এজেন্ট মোড প্রথমে ফ্রি মডেল পুল (Kilo / OVHcloud / Pollinations, ঐচ্ছিক Gemini) ব্যবহার করে; কোনো মডেল না পেলে বা ভুল উত্তর দিলে অফলাইন প্ল্যান নিজেই তৈরি হয়ে যায় — তাই কখনো আটকে যাবেন না।</p>
          </>
        )}
      </section>

      {/* 3) AGENTS */}
      {(running || progress || planError || (cast.length > 0 && !doc && !plan)) && (
        <section className="mod-card clone-card">
          <div className="mod-section-head">
            <h2><Sparkles size={16} /> ৩) এজেন্টরা ক্লোন প্ল্যান লিখছে · Agents write the clone plan</h2>
            {plan && <span className="mod-chip is-mint">{plan.scenes.length} scenes · {plan.totalDuration.toFixed(1)}s</span>}
          </div>
          {stageMsg && <p className="clone-status"><Loader2 size={14} className="spin" /> {stageMsg}</p>}
          {progress && <AgentRunPanel progress={progress} running={running} />}
          {planError && <p className="clone-warn"><AlertTriangle size={14} /> {planError}</p>}
        </section>
      )}

      {/* 4) CAST + PLACES */}
      {cast.length > 0 && (
        <section className="mod-card clone-card">
          <div className="mod-section-head">
            <h2><Sparkles size={16} /> ৪) নতুন মৌলিক চরিত্র ও আলাদা পটভূমি · New clone cast &amp; different village places</h2>
            <span className="mod-chip">Saved as permanent actors</span>
          </div>
          <p className="clone-help">এই ক্লোনের জন্য নতুন বানানো চরিত্র — নাম, জামার রং, চুল ও সাজ মূল ভিডিওর প্যালেট থেকে আলাদা করে বাছা হয়েছে এবং ভিলেজ ওয়ার্ল্ড স্টোরে স্থায়ী ক্লোন অ্যাক্টর হিসেবে সেভ হয়েছে (পরে স্টুডিও/অ্যাক্টরস ট্যাবে ব্যবহার করা যাবে)।</p>
          <div className="clone-cast-grid">
            {cast.map((r) => (
              <div key={r.id} className="clone-cast-card">
                <LookSheet resident={r} compact width={124} height={132} />
                <div>
                  <strong>{r.name}</strong>
                  <span>{r.role} · বয়স {r.age}</span>
                  <span className="clone-shot-swatches">
                    {[r.look.outfitPrimary, r.look.outfitAccent, r.look.skin].map((c, k) => <i key={k} style={{ background: c }} title={c} />)}
                  </span>
                  <span className="clone-cast-tag">স্থায়ী ক্লোন অ্যাক্টর · {r.look.style || r.look.outfitType}</span>
                </div>
              </div>
            ))}
          </div>
          {locations.length > 0 && (
            <>
              <h3 className="clone-subhead">প্রতি শটের ভিলেজ লোকেশন (মূল প্যালেটের সাথে সবচেয়ে আলাদা; একই জায়গার শটে একই লোকেশন)</h3>
              <div className="clone-place-grid">
                {analysisShots.map((s, i) => {
                  const loc = locations[i];
                  if (!loc) return null;
                  return (
                    <div key={s.index} className="clone-place-chip">
                      <LocationThumb id={loc.id} />
                      <div>
                        <strong>শট {s.index} · {loc.nameBn}</strong>
                        <span>{loc.name} · মূল রং {s.dominant}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* 5) RENDER */}
      {(doc || plan) && (
        <section className="mod-card clone-card">
          <div className="mod-section-head">
            <h2><Video size={16} /> ৫) ক্লোন ভিডিও প্রিভিউ ও এক্সপোর্ট · Preview &amp; export (30 fps)</h2>
            {doc && <span className="mod-chip is-mint">{doc.duration.toFixed(1)}s · {doc.clips.filter((c) => c.kind === 'scene').length} scenes · {doc.clips.filter((c) => c.track === 'voice').length} voice · {doc.clips.filter((c) => c.kind === 'text').length} captions</span>}
          </div>
          {notice && <p className="clone-ok"><CheckCircle2 size={14} /> {notice}</p>}
          {stageMsg && <p className="clone-status"><Loader2 size={14} className="spin" /> {stageMsg}</p>}
          {doc && plan && (
            <>
              <TimelinePreview doc={doc} residents={residentsForPreview} player={player} />
              <div className="clone-plan-grid">
                {plan.scenes.map((sc) => (
                  <div key={sc.id} className="clone-scene-row">
                    <div className="clone-scene-head">
                      <strong>শট {sc.index}</strong>
                      <span>{sc.start.toFixed(1)}s → {(sc.start + sc.duration).toFixed(1)}s ({sc.duration.toFixed(1)}s)</span>
                      <span className="mod-chip">{sc.locationNameBn}</span>
                    </div>
                    <span className="clone-scene-title">{sc.title} · {sc.camera} · {sc.emotion}</span>
                    {sc.dialogue.map((l, k) => (
                      <span key={k} className="clone-dialogue-line">
                        <b>{l.speaker}:</b> {l.text}
                        {typeof l.start === 'number' && typeof l.end === 'number' ? <em> [{l.start.toFixed(1)}s–{l.end.toFixed(1)}s]</em> : null}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
              <div className="clone-export-bar">
                <button type="button" className="btn btn-primary" onClick={() => void exportClone('mp4')} disabled={exporting}>
                  {exporting ? <Loader2 size={16} className="spin" /> : <Download size={16} />} {exporting ? 'এক্সপোর্ট হচ্ছে…' : 'MP4 এক্সপোর্ট (৩০ fps, ওয়াটারমার্ক নেই)'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void exportClone('webm')} disabled={exporting}>
                  WebM এক্সপোর্ট
                </button>
                <button type="button" className="btn btn-ghost" onClick={resetAll} disabled={running || exporting}>
                  <Copy size={15} /> আরেকটা বানাও (Clone another)
                </button>
              </div>
              {exporting && (
                <div className="clone-progress">
                  <div className="clone-progress-bar"><i style={{ width: `${Math.max(2, Math.min(100, Math.round(exportProgress * 100)))}%` }} /></div>
                  <span>{exportMsg}</span>
                </div>
              )}
              {!exporting && exportMsg && <p className="clone-ok"><CheckCircle2 size={14} /> {exportMsg}</p>}
              {exported && (
                <div className="clone-exported">
                  <h3 className="clone-subhead">এক্সপোর্ট হওয়া ক্লোন ভিডিও · Exported clone video</h3>
                  {exportedUrl && <video src={exportedUrl} controls playsInline className="clone-result-video" />}
                  <p className="clone-help">
                    {exported.filename} · {fmtSize(exported.size)} · {exported.width}×{exported.height}{exported.fps ? ` · ${exported.fps} fps` : ''}{exported.frames ? ` · ${exported.frames} frames` : ''}{exported.mode ? ` · ${exported.mode === 'offline' ? 'on-device offline WebCodecs' : 'realtime recorder'}` : ''}{exported.hasAudio ? ' · with voice/music audio' : ''}. গ্যালারিতে সেভ হয়েছে ও ডাউনলোড শুরু হয়েছে।
                  </p>
                </div>
              )}
              <p className="clone-help">এক্সপোর্ট আপনার ডিভাইসেই হয় (WebCodecs offline, 30 fps) — কোনো সার্ভার, খরচ বা সীমা নেই। ব্রাউজার সাপোর্ট না করলে এটি রিয়েলটাইম রেকর্ডারে ফলব্যাক করে।</p>
            </>
          )}
        </section>
      )}

      {(error || notice) && !doc && (
        <section className="mod-card clone-card">
          {error && <p className="clone-error"><AlertTriangle size={14} /> {error}</p>}
          {notice && <p className="clone-ok"><CheckCircle2 size={14} /> {notice}</p>}
        </section>
      )}
      {error && doc && <p className="clone-error"><AlertTriangle size={14} /> {error}</p>}

      {/* GALLERY */}
      <section className="mod-card clone-card">
        <div className="mod-section-head">
          <h2><Film size={16} /> বানানো ক্লোন ভিডিও · Clone gallery (this device)</h2>
          <span className="mod-chip">{gallery.length} saved</span>
        </div>
        <p className="clone-help">শেষ হওয়া ক্লোন ভিডিওগুলো এই ব্রাউজারে (IndexedDB) সেভ থাকে — এখান থেকেই চালান, ডাউনলোড করুন বা মুছে ফেলুন। কিছুই আপলোড হয় না।</p>
        {galleryMsg && <p className="clone-warn"><AlertTriangle size={14} /> {galleryMsg}</p>}
        {gallery.length === 0 ? (
          <p className="clone-help">এখনো কোনো ক্লোন ভিডিও সেভ হয়নি। উপরে একটি ভিডিও দেখিয়ে ক্লোন বানিয়ে MP4 এক্সপোর্ট করুন — এখানে দেখা যাবে।</p>
        ) : (
          <div className="clone-gallery-grid">
            {gallery.map((item) => <GalleryCard key={item.id} item={item} onDelete={(id) => void deleteGalleryItem(id)} />)}
          </div>
        )}
      </section>
    </div>
  );
}

function gscriptLabel(name: string) {
  return name ? `স্ক্রিপ্ট: ${name.slice(0, 18)}` : 'স্ক্রিপ্ট আপলোড (ঐচ্ছিক)';
}
