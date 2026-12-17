import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Download, Film, Loader2, Square } from 'lucide-react';
import type { Resident } from '../../lib/world/types';
import type { TimelineDoc } from '../../lib/video/timeline';
import { downloadExport, exportTimeline, timelineMp4Supported, timelineWebmSupported } from '../../lib/video/render';
import { EXPORT_FPS, MAX_EXPORT_SECONDS, offlineFormatsSupported } from '../../lib/video/offlineExport';

interface ExportResultInfo {
  blob: Blob;
  filename: string;
  notes: string[];
  width: number;
  height: number;
  format: string;
  frames?: number;
  fps?: number;
  mode?: 'offline' | 'realtime';
  hasAudio?: boolean;
}

export function TimelineExportBar({ doc, residents, onNote }: { doc: TimelineDoc; residents: Resident[]; onNote?: (msg: string) => void }) {
  const recorderMp4 = useMemo(() => timelineMp4Supported(), []);
  const recorderWebm = useMemo(() => timelineWebmSupported(), []);
  const [offline, setOffline] = useState<{ mp4: boolean; webm: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    offlineFormatsSupported().then((res) => { if (alive) setOffline(res); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  const mp4Ok = offline ? offline.mp4 : recorderMp4;
  const webmOk = offline ? offline.webm : recorderWebm;
  const [format, setFormat] = useState<'mp4' | 'webm'>(() => (timelineMp4Supported() ? 'mp4' : 'webm'));
  const [resolution, setResolution] = useState<'720p' | '1080p'>('720p');
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExportResultInfo | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const map = useMemo(() => new Map(residents.map((r) => [r.id, r])), [residents]);

  const supported = format === 'mp4' ? mp4Ok : webmOk;

  const runExport = async () => {
    if (!supported) {
      setError(`${format.toUpperCase()} is not supported in this browser. Choose ${format === 'mp4' ? 'WebM' : 'MP4'}.`);
      return;
    }
    if (!doc.clips.length) {
      setError('The timeline is empty. Add clips before exporting.');
      return;
    }
    setExporting(true);
    setError(null);
    setResult(null);
    setProgress(0);
    setPhase('prepare');
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await exportTimeline(doc, map, {
        format,
        resolution,
        signal: ctrl.signal,
        onProgress: (info) => {
          setPhase(info.phase);
          setProgress(info.progress);
        },
      });
      downloadExport(res.blob, res.filename);
      setResult({ blob: res.blob, filename: res.filename, notes: res.notes, width: res.width, height: res.height, format: res.format, frames: res.frames, fps: res.fps, mode: res.mode, hasAudio: res.hasAudio });
      const frameText = res.frames ? ` · ${res.frames} frames @ ${res.fps} fps` : '';
      onNote?.(`Exported ${res.filename} (${(res.blob.size / (1024 * 1024)).toFixed(2)} MB${frameText}). No watermark.`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onNote?.('Export cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Export failed.');
      }
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  const phaseLabel = phase === 'prepare' ? 'Preparing media & font…' : phase === 'audio' ? 'Building voice, music & SFX mix…' : phase === 'render' ? 'Rendering frames offline at 30 fps…' : phase === 'finish' ? 'Finishing file…' : '';
  const plannedFrames = Math.round(Math.max(0.5, doc.duration) * EXPORT_FPS);

  return (
    <section className="mod-card ed-export-card">
      <div className="mod-section-head">
        <h2><Film size={17} /> Render & export video</h2>
        <p>Renders the timeline offline frame by frame at {EXPORT_FPS} fps in this browser at {resolution === '1080p' ? '1920 × 1080' : '1280 × 720'} with the voice, music and SFX mix. No watermark. Time steps by 1/{EXPORT_FPS}s and every frame is encoded, so a {doc.duration.toFixed(1)}s video has {plannedFrames} frames even when drawing is slow. The first frame takes longer to set up; on a slow device a long video can take a while (limit {Math.round(MAX_EXPORT_SECONDS / 60)} minutes per file).</p>
      </div>
      <div className="ed-export-controls">
        <div className="ed-seg" role="group" aria-label="Export format">
          <button type="button" className={`ed-seg-btn ${format === 'mp4' ? 'is-on' : ''}`} onClick={() => setFormat('mp4')} disabled={exporting || !mp4Ok} title={mp4Ok ? 'MP4 with H.264 video + Opus audio, 30 fps offline render' : 'MP4 export is not supported in this browser'}>
            MP4 {mp4Ok ? '' : '(not supported here)'}
          </button>
          <button type="button" className={`ed-seg-btn ${format === 'webm' ? 'is-on' : ''}`} onClick={() => setFormat('webm')} disabled={exporting || !webmOk} title={webmOk ? 'WebM with VP9 video + Opus audio, 30 fps offline render' : 'WebM export is not supported in this browser'}>
            WebM {webmOk ? '' : '(not supported here)'}
          </button>
        </div>
        <label className="ed-inline-field">
          <span>Size</span>
          <select value={resolution} onChange={(e) => setResolution(e.target.value as '720p' | '1080p')} disabled={exporting}>
            <option value="720p">720p HD</option>
            <option value="1080p">1080p FHD</option>
          </select>
        </label>
        {exporting ? (
          <button type="button" className="btn btn-secondary" onClick={() => abortRef.current?.abort()}><Square size={14} /> Stop export</button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => void runExport()} disabled={!supported}><Download size={15} /> Export {format.toUpperCase()} video</button>
        )}
      </div>
      {!mp4Ok && !webmOk && (
        <div className="mod-error" role="alert"><div className="mod-error-head"><AlertTriangle size={16} /><b>Video export is not available in this browser</b></div><p>Use a current Chrome, Edge, Firefox or Safari to export the timeline.</p></div>
      )}
      {exporting && (
        <div className="ed-export-progress" aria-live="polite">
          <div className="ed-progress-bar"><span style={{ width: `${Math.round(progress * 100)}%` }} /></div>
          <span><Loader2 size={13} className="spin" /> {phaseLabel} {Math.round(progress * 100)}%{phase === 'render' ? ` · frame ~${Math.min(plannedFrames, Math.round(((progress - 0.12) / 0.85) * plannedFrames))}/${plannedFrames}` : ''}</span>
        </div>
      )}
      {error && (
        <div className="mod-error" role="alert">
          <div className="mod-error-head"><AlertTriangle size={16} /><b>Export failed</b></div>
          <p>{error}</p>
        </div>
      )}
      {result && (
        <div className="ed-export-result" role="status">
          <div className="ed-export-result-head">
            <span className="mod-chip is-mint"><Check size={12} /> Exported · {result.width} × {result.height} · {(result.blob.size / (1024 * 1024)).toFixed(2)} MB{result.frames ? ` · ${result.frames} frames @ ${result.fps} fps` : ''}{result.hasAudio ? ' · with audio' : ''}</span>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => downloadExport(result.blob, result.filename)}><Download size={14} /> Download again</button>
          </div>
          <b className="ed-export-file">{result.filename}</b>
          {result.notes.length > 0 && (
            <ul className="ed-export-notes">
              {result.notes.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          )}
          <p className="mod-fine">The file was saved to your downloads (if the browser blocked the automatic download, press Download again). Nothing was uploaded.</p>
        </div>
      )}
      {!exporting && !result && supported && (
        <p className="mod-fine">Voice export uses the generated voice track: real Bengali TTS (free Google Bengali voice through the project TTS proxy, or a public relay) shaped per character, with an original synthetic cartoon voice as fallback. Each line is cached in this browser after first use. Burned subtitles and the title card are drawn into the video frames.</p>
      )}
    </section>
  );
}
