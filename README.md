# Toonova — Bengali village cartoon studio

Make original village cartoon stories in the browser: 100 residents with look sheets, 15 village
locations, 19 full-body actions, 6 face moods, real Bengali voices, auto-edit timeline and full
offline MP4 / WebM export at 30 fps. Works on computer and phone. Installs as a PWA and ships as a
small Android app.

Owner: **Md Irfan Ahmed Rabbe**

---

## What is in the repo

| Path | What it is |
| --- | --- |
| `src/` | The React + Vite + TypeScript web app (studio, characters, timeline, export, voices) |
| `public/manifest.webmanifest`, `public/sw.js`, `public/icons/` | PWA: app manifest, service worker and icons |
| `server.mjs` | Production server: one small zero-dependency Node file. Serves `dist/` **and** `/api/tts` |
| `android/` | Thin Android app: one WebView that opens the hosted web app (about 50 KB APK) |
| `releases/toonova-android-debug.apk` | Ready debug APK built from `android/` (debug key, installs on any Android 6+ phone) |
| `.github/workflows/build-apk.yml` | Builds the APK on GitHub and publishes it to a Release (download link) |
| `.github/workflows/pages.yml` | Builds the web app and deploys `dist/` to GitHub Pages |
| `dist/` | Built web app (not committed; `npm run build` creates it) |

---

## 1. Run locally

```bash
npm install
npm run dev            # dev server on http://localhost:3000 (has /api/tts)
```

## 2. Production server (web app + real Bengali voice)

`server.mjs` serves the built app and the `/api/tts` voice route from the same origin, so real
Bengali TTS works in production the same way as in the dev server. The client always calls the
relative path `/api/tts`.

```bash
npm run build
npm start              # node server.mjs -> http://0.0.0.0:8080
# PORT=3000 npm start  (or set PORT in the host panel)
```

Routes:

- `GET /` and `GET /assets/*` — static files from `dist/` (gzip, long cache for hashed assets)
- `GET /api/tts?lang=bn&text=...` — Google Bengali voice proxied as `audio/mpeg`, CORS `*`, in-memory cache
- `GET /api/health` — JSON status

Environment variables: `PORT` (default `8080`), `HOST` (default `0.0.0.0`), `DIST_DIR` (default `dist`).

### Deploy the server (free / cheap options that run Node)

Any host that runs a Node process works. Example steps:

- **Render** (free web service): New → Web Service → connect the repo →
  Build command `npm ci && npm run build`, Start command `npm start`. Render sets `PORT` itself.
- **Railway / Fly.io / a VPS**: same two commands (`npm run build`, `npm start`), Node 18 or newer.

After deploy, open `https://YOUR-SERVER/api/health` — it must show `"ok": true`. That URL is the
web app for phones and computers, and it is the URL you give the Android app.

### Deploy to a static-only host (GitHub Pages, Netlify static, etc.)

GitHub Pages only serves files. It cannot run `/api/tts`. This repo still works there, with limits:

- `pages.yml` deploys the web app to `https://USER.github.io/toonova/`.
- **Best case:** also deploy `server.mjs` somewhere (Render, Railway, VPS) and set the repository
  variable **`TTS_API_BASE`** to that URL (for example `https://toonova-server.onrender.com`).
  The Pages build then calls `https://toonova-server.onrender.com/api/tts` for real Bengali voices.
- **Without a server:** the app tries `/api/tts` (fails on static host), then a public relay
  (`api.allorigins.win`, often slow or down), then the built-in synth cartoon voice. It stays
  usable, but real Bengali voice is not guaranteed.
- For a local static build with a voice server: `VITE_API_BASE=https://your-server npm run build`.

## 3. Install as an app on Android (PWA, no Play Store)

1. Open the web app in Chrome on the phone (HTTPS is required; GitHub Pages and the Node server both give HTTPS).
2. Chrome menu (⋮) → **Add to Home screen** → **Install**. Or tap the **“Install Toonova app”** button that appears bottom-right.
3. It opens full-screen with its own icon. The service worker caches the app shell, so it opens fast and shows the shell even when the network is slow.

## 4. Android app (thin WebView wrapper for 2 GB RAM phones)

`android/` is a plain Android project with **one Activity and one WebView**. No heavy libraries, no
Capacitor runtime: the APK is about **50 KB** and all heavy work (voices, drawing, video export)
runs in the WebView or on the server.

- Web address: the APK opens `BuildConfig.APP_URL`. Set it with `-PtoonovaUrl=https://...` or the
  repository variable `APP_URL`. If it is empty, the app asks for the address on first run and
  remembers it.
- Export downloads: MP4/WebM exports are `blob:` files; the app saves them to
  `Downloads/Toonova/` and shows a toast.
- Offline: a simple "Try again" page appears if the server cannot be reached.
- Requirements: Android 6.0+ (minSdk 23), targetSdk 34.

### Ready APK in this repo

`releases/toonova-android-debug.apk` was built from `android/` in this workspace (debug key,
minSdk 23, targetSdk 34, 48 KB). Copy it to the phone, open it, allow "Install unknown apps".
This APK has no baked URL, so the app asks for the web address on first run.

### Automatic builds on GitHub Actions

`.github/workflows/build-apk.yml` runs on every push to `main` that touches `android/` (and on
demand from the Actions tab):

1. JDK 17 + Android SDK (platform 34, build-tools 34.0.0)
2. Builds `assembleDebug` — or `assembleRelease` if the signing secrets exist
3. Uploads the APK as the **`toonova-apk`** artifact
4. Publishes it to a GitHub Release named `apk-build-<N>` ("latest" release), so the APK has a direct download link:
   `https://github.com/USER/toonova/releases/latest`

Optional settings (repo → Settings → Secrets and variables → Actions):

| Name | Type | Use |
| --- | --- | --- |
| `APP_URL` | Variable | Web app address baked into the APK, e.g. `https://USER.github.io/toonova/` or your server URL |
| `TTS_API_BASE` | Variable | Server URL used by the Pages build for real Bengali voice |
| `KEYSTORE_B64` | Secret | `base64 -w0 your-release.jks` — if set, a signed release APK is built |
| `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD` | Secrets | Keystore details for the signed build |

### Build the APK locally

```bash
# Needs JDK 17 and an Android SDK with platform 34 + build-tools 34.0.0
cd android
./gradlew assembleDebug -PtoonovaUrl=https://YOUR-TOONOVA-URL/
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

## 5. Publish to GitHub (one-time steps for the owner)

The workspace where this was built had no GitHub login, so **nothing was pushed** from here.
Do these steps once on a computer with access to your GitHub account:

```bash
# 1) Create an empty repo named "toonova" at https://github.com/new (no README, no .gitignore)

# 2) From the project folder (the branch "main" already points at the finished commit):
git remote add origin https://github.com/YOUR-USERNAME/toonova.git
git push -u origin main

# 3) Optional: turn on Pages from the command line (or do it in the web UI):
gh api -X POST repos/YOUR-USERNAME/toonova/pages -f build_type=workflow

# 4) Optional: set the web app URL for the APK build and the voice server for Pages
gh variable set APP_URL -b "https://YOUR-USERNAME.github.io/toonova/" -R YOUR-USERNAME/toonova
gh variable set TTS_API_BASE -b "https://YOUR-SERVER-URL" -R YOUR-USERNAME/toonova
```

Then:

- **Web app (Pages):** Settings → Pages → Build and deployment → Source: **GitHub Actions**.
  The `pages.yml` workflow publishes it at `https://YOUR-USERNAME.github.io/toonova/`.
- **APK:** the `build-apk.yml` workflow runs on the push. Open the **Releases** page of the repo
  and download `toonova-debug.apk` from the latest `apk-build-*` release.

## What was verified in this workspace

- `npm run build` passes (`tsc --noEmit` + Vite build) with relative base `./`.
- `node server.mjs` serves the app and `/api/tts` returns real MP3 Bengali audio (`200`, `audio/mpeg`, 28 KB in 0.2 s).
- In the browser on the production server: app loads, service worker activates and controls the page, manifest and 3 icons load, `/api/tts` returns MP3, and the page reloads offline from the cache.
- `manifest.webmanifest` is valid JSON with 192/512/maskable icons.
- Both workflow YAML files parse.
- `android/` built locally with JDK 17 + Android SDK 34 (`assembleDebug`), APK is signed (v1+v2) with the debug key and has launcher activity `com.toonova.app.MainActivity`.
- **Not verified:** nothing was deployed or pushed to GitHub from this workspace; the APK was not installed on a real phone.
