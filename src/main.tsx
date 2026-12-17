import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/dm-sans';
import './styles/global.css';
import './styles/landing.css';
import './styles/studio.css';
import './styles/editor.css';
import './styles/modules.css';
import './styles/timeline.css';
import App from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

/* ------------------------- PWA: service worker + install ------------------------- */

const isSecure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
if ('serviceWorker' in navigator && isSecure) {
  window.addEventListener('load', () => {
    const swUrl = new URL('sw.js', document.baseURI).href;
    navigator.serviceWorker.register(swUrl, { scope: new URL('./', document.baseURI).pathname }).catch(() => {
      /* service worker is an optional speed-up; the app works without it */
    });
  });
}

// Show a small "Install app" button when the browser offers installation (Chrome / Edge on Android
// and desktop). On Android the same install is also available from the browser menu.
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: string }>;
}
let installPrompt: InstallPromptEvent | null = null;
let installBtn: HTMLButtonElement | null = null;

function removeInstallButton() {
  if (installBtn) {
    installBtn.remove();
    installBtn = null;
  }
}

function showInstallButton() {
  if (installBtn || !installPrompt) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Install Toonova app';
  btn.setAttribute('aria-label', 'Install Toonova as an app on this device');
  btn.style.cssText = [
    'position:fixed', 'right:16px', 'bottom:16px', 'z-index:2147483000',
    'padding:11px 16px', 'border-radius:999px', 'border:1px solid rgba(255,255,255,0.22)',
    'background:linear-gradient(135deg,#FF8A5B,#FF4F6D)', 'color:#150d17', 'font:700 14px/1 "DM Sans",system-ui,sans-serif',
    'box-shadow:0 10px 26px rgba(0,0,0,0.45)', 'cursor:pointer',
  ].join(';');
  btn.addEventListener('click', async () => {
    removeInstallButton();
    const ev = installPrompt;
    installPrompt = null;
    try {
      await ev?.prompt();
    } catch {
      /* user dismissed */
    }
  });
  document.body.appendChild(btn);
  installBtn = btn;
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as InstallPromptEvent;
  showInstallButton();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  removeInstallButton();
});
