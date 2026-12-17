// Toonova production server: one small zero-dependency Node file.
// It serves the built web app from ./dist and provides the /api/tts proxy route, so the real
// Bengali voice works in production exactly like it does in the dev server.
//
//   npm run build && npm start        (PORT=8080 by default)
//
// Routes:
//   GET /api/tts?lang=bn&text=...     free Google Translate Bengali voice, returned as audio/mpeg
//   GET /api/health                   small JSON status
//   GET /*                            static files from dist/ (SPA fallback to index.html)
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, process.env.DIST_DIR || 'dist');
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const TTS_TIMEOUT_MS = Number(process.env.TTS_TIMEOUT_MS || 9000);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.txt', '.map']);

/* ------------------------------ TTS proxy route ----------------------------- */

// Small in-memory cache so repeated lines (and several phones) do not hit Google again.
const ttsCache = new Map(); // url -> { buf, type }
const TTS_CACHE_MAX = 200;

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(body);
}

function cors(res, req) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Type, Content-Length');
  if (req && req.headers.origin) res.setHeader('Vary', 'Origin');
}

async function handleTts(req, res, url) {
  cors(res, req);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const rawText = (url.searchParams.get('text') || '').trim();
  const lang = (url.searchParams.get('lang') || 'bn').slice(0, 8);
  if (!rawText) {
    sendJson(res, 400, { error: 'missing text' });
    return;
  }
  // Google Translate TTS accepts about 200 characters per request.
  const text = rawText.slice(0, 200);
  const slow = url.searchParams.get('speed') === 'slow' ? '&ttsspeed=0.7' : '';
  const target = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(text)}${slow}`;
  const cached = ttsCache.get(target);
  if (cached) {
    res.writeHead(200, {
      'Content-Type': cached.type,
      'Content-Length': cached.buf.length,
      'Cache-Control': 'public, max-age=86400',
      'X-Toonova-TTS': 'cache',
    });
    res.end(req.method === 'HEAD' ? undefined : cached.buf);
    return;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TTS_TIMEOUT_MS);
  try {
    const upstream = await fetch(target, {
      signal: ctrl.signal,
      headers: { 'User-Agent': UA, Referer: 'https://translate.google.com/', Accept: '*/*' },
    });
    if (!upstream.ok) {
      sendJson(res, 502, { error: `tts upstream HTTP ${upstream.status}` });
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    const type = upstream.headers.get('content-type') || 'audio/mpeg';
    if (!buf.length) {
      sendJson(res, 502, { error: 'tts upstream returned no audio' });
      return;
    }
    ttsCache.set(target, { buf, type });
    if (ttsCache.size > TTS_CACHE_MAX) {
      const oldest = ttsCache.keys().next().value;
      ttsCache.delete(oldest);
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': buf.length,
      'Cache-Control': 'public, max-age=86400',
      'X-Toonova-TTS': 'google-bn',
    });
    res.end(req.method === 'HEAD' ? undefined : buf);
  } catch (err) {
    const msg = err && err.name === 'AbortError' ? 'tts upstream timed out' : 'tts upstream unreachable';
    sendJson(res, 502, { error: msg });
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------- Static files ------------------------------- */

function safeJoin(root, reqPath) {
  const decoded = decodeURIComponent(reqPath);
  const target = path.resolve(root, '.' + decoded);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

async function sendFile(req, res, filePath, stat) {
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const rel = path.relative(DIST, filePath).split(path.sep).join('/');
  // Hashed build assets can be cached forever; the shell, service worker and manifest must revalidate.
  const immutable = rel.startsWith('assets/');
  const headers = {
    'Content-Type': type,
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };
  // Service worker must be allowed to control the whole scope.
  if (rel === 'sw.js') headers['Service-Worker-Allowed'] = '/';
  const wantsGzip = COMPRESSIBLE.has(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] || '')) && stat.size > 1024;
  if (wantsGzip) {
    const buf = await fsp.readFile(filePath);
    const gz = zlib.gzipSync(buf, { level: 6 });
    headers['Content-Encoding'] = 'gzip';
    headers['Content-Length'] = gz.length;
    headers['Vary'] = 'Accept-Encoding';
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : gz);
    return;
  }
  headers['Content-Length'] = stat.size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).on('error', () => res.destroy()).pipe(res);
}

async function serveStatic(req, res, url) {
  let pathname = url.pathname;
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  let filePath = safeJoin(DIST, pathname);
  if (!filePath) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }
  let stat = null;
  try {
    stat = await fsp.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = await fsp.stat(filePath);
    }
  } catch {
    stat = null;
  }
  if (!stat) {
    // SPA fallback: app routes (hash routes never reach the server, but plain paths might).
    const ext = path.extname(pathname);
    if (!ext) {
      const indexPath = path.join(DIST, 'index.html');
      try {
        const indexStat = await fsp.stat(indexPath);
        await sendFile(req, res, indexPath, indexStat);
        return;
      } catch { /* dist not built */ }
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('Not found');
    return;
  }
  await sendFile(req, res, filePath, stat);
}

/* ---------------------------------- Server --------------------------------- */

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  let url;
  try {
    url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      res.writeHead(405, { Allow: 'GET, HEAD, OPTIONS' });
      res.end('Method not allowed');
      return;
    }
    if (url.pathname === '/api/health') {
      let built = false;
      try { built = (await fsp.stat(path.join(DIST, 'index.html'))).isFile(); } catch { built = false; }
      sendJson(res, built ? 200 : 503, {
        ok: built,
        name: 'toonova',
        version: '1.0.0',
        staticBuilt: built,
        ttsProxy: '/api/tts',
        ttsProvider: 'Google Translate Bengali voice (free, keyless)',
      });
      return;
    }
    if (url.pathname === '/api/tts') {
      await handleTts(req, res, url);
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'unknown api route' });
      return;
    }
    await serveStatic(req, res, url);
  } catch (err) {
    console.error('[toonova] request failed', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Server error');
    } else {
      res.end();
    }
  } finally {
    if (process.env.LOG_REQUESTS === '1') {
      console.log(`${req.method} ${url.pathname} -> ${res.statusCode} ${Date.now() - started}ms`);
    }
  }
});

async function main() {
  try {
    const st = await fsp.stat(path.join(DIST, 'index.html'));
    if (!st.isFile()) throw new Error('index.html is not a file');
  } catch {
    console.error(`[toonova] dist/index.html not found in ${DIST}. Run "npm run build" first.`);
    process.exit(1);
  }
  server.listen(PORT, HOST, () => {
    console.log(`Toonova server listening on http://${HOST}:${PORT} (serving ${DIST})`);
    console.log(`TTS proxy ready at http://${HOST}:${PORT}/api/tts?lang=bn&text=...`);
  });
}

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));

main();
