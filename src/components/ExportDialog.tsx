import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Film, Image as ImageIcon, Loader2, Lock, RefreshCw, Video, X } from 'lucide-react';
import type { Project } from '../types';
import {
  EXPORT_RESOLUTIONS,
  downloadBlob,
  exportToonova,
  isMp4Supported,
  isWebmSupported,
  type ExportFormat,
  type ExportResolutionId,
  type ExportResult,
} from '../lib/exporter';

export interface ExportDialogProps {
  project: Project;
  plan: 'free' | 'pro';
  onClose: () => void;
}

type Phase = 'options' | 'running' | 'done' | 'error';

const FORMAT_META: { id: ExportFormat; title: string; sub: string; icon: typeof Film }[] = [
  { id: 'mp4', title: 'MP4', sub: 'Best for sharing and editing', icon: Film },
  { id: 'webm', title: 'WebM', sub: 'Open format fallback', icon: Video },
  { id: 'gif', title: 'GIF', sub: 'Silent looping clip · 12 fps', icon: ImageIcon },
];

export function ExportDialog({ project, plan, onClose }: ExportDialogProps) {
  const mp4Ok = useRef(isMp4Supported()).current;
  const webmOk = useRef(isWebmSupported()).current;
  const [format, setFormat] = useState<ExportFormat>(() => (mp4Ok ? 'mp4' : webmOk ? 'webm' : 'gif'));
  const [resId, setResId] = useState<ExportResolutionId>('720p');
  const [phase, setPhase] = useState<Phase>('options');
  const [progress, setProgress] = useState(0);
  const [frameInfo, setFrameInfo] = useState({ frame: 0, total: Math.round(project.duration * project.fps) });
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const previewHostRef = useRef<HTMLDivElement>(null);

  const resolution = EXPORT_RESOLUTIONS.find((r) => r.id === resId) ?? EXPORT_RESOLUTIONS[0];
  const running = phase === 'running';
  const availableFormat = (id: ExportFormat) => (id === 'mp4' ? mp4Ok : id === 'webm' ? webmOk : true);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !running) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running, onClose]);

  const selectedFormat = availableFormat(format) ? format : 'gif';
  const totalFrames = Math.round(project.duration * project.fps);

  const startExport = async () => {
    setError(null);
    setResult(null);
    setProgress(0);
    setFrameInfo({ frame: 0, total: totalFrames });
    previewHostRef.current?.replaceChildren();
    setPhase('running');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await exportToonova({
        project,
        format: selectedFormat,
        resolution,
        signal: controller.signal,
        onProgress: (info) => {
          setProgress(info.progress);
          if (info.totalFrames) setFrameInfo({ frame: info.frame ?? 0, total: info.totalFrames });
        },
        onPreviewCanvas: (canvas) => {
          canvas.className = 'export-preview-canvas';
          previewHostRef.current?.replaceChildren(canvas);
        },
      });
      abortRef.current = null;
      setResult(res);
      setPhase('done');
      setProgress(1);
      downloadBlob(res.blob, res.filename);
    } catch (err) {
      abortRef.current = null;
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      if (isAbort) {
        setPhase('options');
        setError('Export cancelled.');
      } else {
        setPhase('error');
        setError(err instanceof Error ? err.message : 'Export failed. Try another format.');
      }
    }
  };

  const cancelExport = () => {
    abortRef.current?.abort();
  };

  const exportAgain = () => {
    previewHostRef.current?.replaceChildren();
    setResult(null);
    setError(null);
    setProgress(0);
    setPhase('options');
  };

  const percent = Math.round(progress * 100);
  const sizeText = result ? (result.blob.size >= 1048576 ? `${(result.blob.size / 1048576).toFixed(2)} MB` : `${Math.max(1, Math.round(result.blob.size / 1024))} KB`) : '';
  const showPreview = phase === 'running' || phase === 'done';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="export-title" onMouseDown={(e) => { if (e.target === e.currentTarget && !running) onClose(); }}>
      <div className="export-card">
        <header className="export-head">
          <div>
            <span className="eyebrow">Export</span>
            <h2 id="export-title">Render “{project.name}”</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={running} aria-label="Close export dialog">
            <X size={18} />
          </button>
        </header>

        <div className="export-body">
          {!showPreview && (
            <>
              {error && (
                <div className="export-banner is-error" role="alert">
                  <AlertTriangle size={17} /> <span>{error}</span>
                </div>
              )}

              <div className="export-section">
                <div className="export-section-head">
                  <h3>Format</h3>
                  <span className="export-note-pill">No watermark · Clean output</span>
                </div>
                <div className="export-format-grid">
                  {FORMAT_META.map((f) => {
                    const available = availableFormat(f.id);
                    const Icon = f.icon;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        className={`export-option ${selectedFormat === f.id ? 'is-active' : ''} ${!available ? 'is-disabled' : ''}`}
                        onClick={() => available && setFormat(f.id)}
                        disabled={!available}
                        aria-pressed={selectedFormat === f.id}
                        title={available ? f.sub : `${f.title} recording is not supported in this browser`}
                      >
                        <span className="export-option-icon"><Icon size={18} /></span>
                        <span className="export-option-text">
                          <strong>{f.title} {f.id === 'mp4' && mp4Ok && <em className="mini-tag">Recommended</em>}</strong>
                          <small>{available ? f.sub : 'Not supported in this browser'}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {!mp4Ok && (
                  <p className="export-hint">This browser cannot record MP4. Toonova picked {webmOk ? 'WebM' : 'GIF'} for you. Chrome or Edge on desktop usually supports MP4.</p>
                )}
                {selectedFormat !== 'gif' && project.audio && <p className="export-hint is-good">The audio clip “{project.audio.name}” will be included.</p>}
              </div>

              <div className="export-section">
                <h3>Resolution</h3>
                <div className="export-res-grid">
                  {EXPORT_RESOLUTIONS.map((r) => {
                    const locked = r.pro && plan !== 'pro';
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={`export-res ${resId === r.id ? 'is-active' : ''} ${locked ? 'is-locked' : ''}`}
                        onClick={() => { if (!locked) setResId(r.id); }}
                        disabled={locked}
                        aria-pressed={resId === r.id}
                        title={locked ? '4K Ultra is part of Pro' : r.sub}
                      >
                        <span className="export-res-top">
                          <strong>{r.label}</strong>
                          {r.pro && <em className={`pro-tag ${locked ? 'is-locked' : ''}`}>{locked ? <><Lock size={11} /> Pro</> : 'Pro'}</em>}
                        </span>
                        <small>{r.sub}</small>
                      </button>
                    );
                  })}
                </div>
                {plan !== 'pro' && (
                  <p className="export-hint">4K Ultra is part of Pro. Open <strong>Preview Pro</strong> on the pricing page to test it locally.</p>
                )}
                {selectedFormat === 'gif' && <p className="export-hint">GIF exports at {resolution.width >= 3840 ? 800 : resolution.width >= 1920 ? 640 : 480}p and 12 fps to keep the file light.</p>}
              </div>

              <div className="export-summary">
                <div><span>Length</span><strong>{project.duration.toFixed(1)} s</strong></div>
                <div><span>Frame rate</span><strong>{project.fps} fps</strong></div>
                <div><span>Frames</span><strong>{totalFrames}</strong></div>
                <div><span>Output</span><strong>{resolution.label}</strong></div>
              </div>
              <p className="export-hint">
                {selectedFormat === 'gif'
                  ? 'GIF frames render as fast as your device allows. Keep this tab open while it works.'
                  : `Video renders in real time while recording, so a ${project.duration}-second scene takes about ${project.duration} seconds. Keep this tab open.`}
              </p>
            </>
          )}

          <div className={`export-preview-wrap ${showPreview ? '' : 'is-hidden'}`}>
            <div className="export-preview" ref={previewHostRef} />
            {phase === 'running' && (
              <div className="export-progress-box" role="status" aria-live="polite">
                <div className="export-progress-head">
                  <span className="export-recording"><span className="rec-dot" /> {selectedFormat === 'gif' ? 'Building GIF' : 'Recording in real time'}</span>
                  <strong>{percent}%</strong>
                </div>
                <div className="export-progress-track"><span style={{ width: `${percent}%` }} /></div>
                <p>
                  {selectedFormat === 'gif'
                    ? `Frame ${frameInfo.frame} of ${frameInfo.total}`
                    : `Frame ${frameInfo.frame} of ${frameInfo.total} · ${resolution.width} × ${resolution.height}`}
                </p>
              </div>
            )}
            {phase === 'done' && result && (
              <div className="export-done" role="status" aria-live="polite">
                <div className="export-done-title">
                  <CheckCircle2 size={20} /> <strong>Your {result.format.toUpperCase()} is ready</strong>
                </div>
                <p className="export-done-file">{result.filename} · {sizeText} · {result.width} × {result.height}</p>
                {result.note && <p className="export-hint">{result.note}</p>}
                <p className="export-hint">The file was sent to your browser downloads. Use the button below if you need it again.</p>
              </div>
            )}
          </div>
        </div>

        <footer className="export-foot">
          {phase === 'running' && (
            <>
              <p className="export-foot-note">Rendering uses this tab. You can cancel at any time.</p>
              <div className="export-foot-actions">
                <button type="button" className="btn btn-ghost" onClick={cancelExport}>Cancel export</button>
              </div>
            </>
          )}
          {phase === 'done' && result && (
            <>
              <p className="export-foot-note">Export finished with no watermark.</p>
              <div className="export-foot-actions">
                <button type="button" className="btn btn-ghost" onClick={exportAgain}><RefreshCw size={15} /> Export another</button>
                <button type="button" className="btn btn-secondary" onClick={() => downloadBlob(result.blob, result.filename)}><Download size={15} /> Download again</button>
                <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
              </div>
            </>
          )}
          {(phase === 'options' || phase === 'error') && (
            <>
              <p className="export-foot-note">Everything renders on this device. Nothing is uploaded.</p>
              <div className="export-foot-actions">
                <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
                <button type="button" className="btn btn-primary" onClick={startExport}>
                  {phase === 'error' ? <><RefreshCw size={15} /> Try again</> : <><Download size={15} /> Export {selectedFormat.toUpperCase()}</>}
                </button>
              </div>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
