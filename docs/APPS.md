# Proofpress apps — desktop and phone

Proofpress ships as independent desktop and phone apps that share one
cockpit UI. There is no account and no hosted sync: each device owns its
books, and work moves by **export/import project** (one `.proofpress.zip`
per book, from the **ship → import · export** panel in the tools).

Design: [`docs/superpowers/specs/2026-12-12-desktop-mobile-apps-design.md`](superpowers/specs/2026-12-12-desktop-mobile-apps-design.md).

## Desktop app (Electron)

```bash
npm install
npm run app:dev        # launches the shell; it spawns the local server
npm run app:dist       # packages installers into release/ (electron-builder)
```

How it works: `electron/main.cjs` starts the real server
(`src/server/index.mjs`) under Electron's bundled Node on
`127.0.0.1:5173` and opens it in a hardened window. Your books live in a
writable data folder (`<userData>/proofpress-data`, seeded with the
starter book on first launch) that mirrors the repo layout — the shell
sets `PROOFPRESS_DATA_DIR` and creates a `src` junction back to the
bundled code, so engine tools work unchanged.

First-launch downloads to expect: Playwright Chromium
(`npx playwright install chromium`) for check/shot/export, and `ffmpeg`
on your PATH for film/shorts. Code signing/notarization is not set up —
unsigned builds show the usual OS warnings until you sign them.

## Phone app (Capacitor, Android scaffold included)

```bash
npm install
npm run build:app      # vite build -> dist/
npx cap add android    # already generated in android/ (regenerate if needed)
npx cap sync           # copies dist/ into the Android project
npm run cap:android    # sync + open Android Studio
```

The Android project in `android/` was generated on a machine **without**
the Android SDK: it syncs and is ready to open, but building an APK
needs Android Studio / SDK installed. iOS must be added on a Mac
(`npx cap add ios`) — it cannot be generated on Windows.

### How the phone app connects

- **Standalone (default, no server):** the app keeps its own book copies
  on the device (IndexedDB library). Reading, editing sources,
  importing/exporting projects, and viewing the built book all work
  offline. Build/check/screenshots/PDF/film need the desktop engine.
- **Connected:** point the app at your desktop server (same Wi-Fi or a
  private VPN such as Tailscale): set
  `localStorage.proofpressServerUrl` to e.g. `http://192.168.1.20:5173`,
  or load the server URL directly in the shell. Full tools then run on
  the desktop; the phone is the screen.

## Trust model — read this

The server has **no authentication**. `UI_HOST=0.0.0.0` exposes file
read/write and tool execution to whoever can reach the port. Use it
only on a trusted home network or a private VPN — never on the public
internet. API keys you paste in stay on the device that entered them
(browser/app storage; the secure OS vault bridge is a documented
follow-up) and are sent to your own server per request. They are never
included in exported project zips.
