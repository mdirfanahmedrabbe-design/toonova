import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Stage 4: small same-origin TTS proxy route.
 * The free Google Translate Bengali voice returns audio/mpeg but sends no CORS header, so the
 * browser cannot fetch it directly. This middleware fetches the voice server-side and returns the
 * audio with CORS enabled. It runs in `vite` dev and `vite preview`. A static-only host has no
 * server route; the app then tries a public relay and finally the built-in cartoon voice synth.
 */
function ttsProxy(): Plugin {
  type Req = { url?: string };
  type Res = {
    statusCode: number;
    setHeader(name: string, value: string): void;
    end(body?: string | Uint8Array): void;
  };
  const handler = async (req: Req, res: Res, next: () => void) => {
    if (!req.url || !req.url.startsWith('/api/tts')) return next();
    try {
      const u = new URL(req.url, 'http://localhost');
      const text = (u.searchParams.get('text') || '').slice(0, 200);
      const lang = (u.searchParams.get('lang') || 'bn').slice(0, 8);
      const slow = u.searchParams.get('speed') === 'slow' ? '&ttsspeed=0.7' : '';
      if (!text.trim()) {
        res.statusCode = 400;
        res.end('missing text');
        return;
      }
      const target = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(text)}${slow}`;
      const r = await fetch(target, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
          Referer: 'https://translate.google.com/',
        },
      });
      if (!r.ok) {
        res.statusCode = 502;
        res.end('tts upstream ' + r.status);
        return;
      }
      const bytes = new Uint8Array(await r.arrayBuffer());
      res.statusCode = 200;
      res.setHeader('Content-Type', r.headers.get('content-type') || 'audio/mpeg');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.end(bytes);
    } catch {
      res.statusCode = 502;
      res.end('tts failed');
    }
  };
  return {
    name: 'toonova-tts-proxy',
    configureServer(server) {
      server.middlewares.use(handler as never);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler as never);
    },
  };
}

export default defineConfig({
  // Relative asset URLs: the same dist/ works at a domain root (server.mjs) and in a sub-folder
  // such as https://USER.github.io/toonova/ (GitHub Pages). The app uses hash routes.
  base: './',
  plugins: [react(), ttsProxy()],
  server: {
    host: '0.0.0.0',
    port: 3000,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
});
