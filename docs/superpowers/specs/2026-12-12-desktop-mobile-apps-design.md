# Desktop and phone apps — design

Date: 2026-12-12
Status: approved in chat by the product owner ("phone = full writing and
generating with your own API keys; final fit-checking, screenshots, PDF and
film rendering marked desktop-only"), then "go ahead".

## Intent

Proofpress today is a local engine (`src/engine/tools`) plus a browser
cockpit (`src/client` + `src/server`). The owner wants it usable as:

- a **desktop app** for the full engine, and
- a **phone app** for writing, reviewing and AI-generating on the go,

with **no paid hosting and no always-on server**. The two devices are
**independent**: each owns its books, and work moves between them by an
explicit **import / export project** action (a single `.proofpress.zip`).
Browser hosting is out of scope for now.

## Goals

1. One responsive cockpit UI, revamped as an *app* on both form factors:
   - Desktop (wide): app sidebar navigation; header stays the title bar
     (book picker, new/delete, browser-ready pill — existing hooks kept).
   - Phone (narrow): bottom tab bar (Source / Preview / Tools), 48px+
     touch targets, one pane at a time (existing `data-pane` mechanism).
2. **Export project**: download one zip per book containing the source
   files (`book.json`, interior, `VOICE.md`, `blocks.md`), `images/`,
   the built `book.html` when present, `storyboard.json` when present,
   and a `manifest.json` (`format`, `slug`, `exportedAt`, file list).
   Heavy generated trees (`video/`, `shorts/`, page PNGs, PDFs) are not
   exported. **API keys are never in the zip.**
3. **Import project**: upload a zip, validate it, extract into the
   library under a safe slug. Existing book with the same slug is never
   overwritten silently: without explicit confirmation the server
   refuses with 409; with confirmation the old folder is replaced.
   Interior file is renamed if the target slug differs.
4. **Secure on-device API keys (report-only in v1 — builder-check call)**:
   the BYOK layer (`src/shared/byok.js`) gains a storage-location report
   (`storedKeysLocation()`); native shells expose a presence flag
   (`window.__PROOFPRESS_APP__`). The async Keychain/Keystore/`safeStorage`
   bridge is deferred (see below) — v1 keys stay in the existing sync
   session/local storage, are shown masked, and are excluded from exports.
5. **Desktop shell (Electron v1)**: `electron/main.cjs` spawns the
   existing Node server (`ELECTRON_RUN_AS_NODE`) and opens it in a
   hardened `BrowserWindow` (context isolation, no node integration).
   Books live in a writable data dir (`PROOFPRESS_DATA_DIR`, default =
   code root, so CLI/dev behaviour is unchanged); on first launch the
   shell seeds it from the bundled starter book.
6. **Phone shell (Capacitor)**: `capacitor.config.ts` wraps the same UI;
   the webview loads a server URL the user configures (their desktop on
   LAN or any reachable server). Android project is generated where the
   SDK allows; iOS is added on a Mac (documented, not faked).

## Non-goals

- Cloud hosting, accounts, or background sync (explicitly rejected: free only).
- Running Playwright Chromium / ffmpeg on a phone.
- Code signing / store submission (documented steps, needs owner accounts).
- Rewriting panels or engine tools; the engine stays the single source
  of truth and the UI keeps driving the same CLI tools.

## Constraints and decisions (owner's calls highlighted)

- **Independent devices, manual transfer** (owner's decision). Mitigation:
  timestamped manifest + older-copy warning on import, replace requires
  explicit confirmation.
- **Phone = authoring with user's own API keys** (owner's decision);
  fit-check, shots, PDF print and film/shorts rendering are labelled
  desktop-only in the UI where they appear on narrow layouts.
- **Tests are the contract**: the 158-assertion cockpit suite drives the
  UI through selectors (`button.step`, `.tab-grp[data-group]`,
  `.tab-menu [data-tab]`, `.top-mid select`, `.paneswitch`, `.modal`, …).
  The revamp restyles and rearranges but keeps those hooks; only the
  pane switcher’s position changes (top strip → bottom tab bar), which
  its tests already tolerate because they click by label/pressed state.
- Zip reading reuses `lib/zip.mjs` (`unzipStore`, store + deflate).
  Import rejects: absolute/`..` paths, entries outside the allowed set,
  missing `book.json`, unsafe slugs, oversized bodies (>25 MB JSON).

## Server changes (`src/server/index.mjs`)

- `CODE_ROOT` (where the server/engine/client live) stays as today.
  `ROOT` becomes the *data* root: `PROOFPRESS_DATA_DIR || CODE_ROOT`.
  `BOOKS` and page packs resolve under `ROOT`; `/preview` serves
  `books/**` and `pages/**` from `ROOT` and everything else (engine CSS)
  from `CODE_ROOT`; Vite root is `CODE_ROOT`.
- **Mirrored data layout (builder-check call):** when a data dir is set,
  it mirrors the code layout — `books/` (writable, seeded on first
  launch), `pages/`, and a `src` junction/symlink to the code `src`.
  Engine tools mostly resolve assets from their own file location and
  receive book paths relative to the server's `cwd` (= data root), and
  built pages resolve `../../src/engine/…` inside the mirror, so tools
  keep working on data-root books without threading a data root through
  every tool. Acceptance for Electron v1: cockpit-driven
  build/check/shot/export/publish/video on data-root books. Tools that
  resolve `books/<slug>` from their own root regardless of cwd (noted:
  shorts ideation) get a cwd-relative fix where trivial, else are
  documented as a limitation.
- New endpoints:
  - `GET /api/export-project?book=<slug>` → zip download.
  - `POST /api/import-project` `{ fileBase64, fileName?, slug?, replace? }`
    → `{ ok, slug, replaced, files, exportedAt }` or 400/409.

## UI changes

- `layout.css`: sidebar track in the desktop grid; `.tab-groups` becomes
  a vertical nav whose menus expand inline; `.paneswitch` becomes a
  fixed bottom tab bar under 1100px with safe-area padding; 44px+
  targets under 820px.
- New `projects` tool in the **ship** group (`OutTabs`) and
  `ProjectTransferPanel` with Export (download) and Import
  (file pick → preview slug → replace confirmation → done notice).
- `KeysPanel` states where keys live on this device and that they are
  never exported. `byok.js` exports `storedKeysLocation()`.

## Verification

- `npm run lint` clean.
- Full suite (`node tests/run.mjs`) green, including new API tests:
  export contains manifest + sources (no keys, no `video/`), import
  round-trips into a new slug, 409 without `replace`, traversal entry
  rejected.
- Electron: `node --check electron/main.cjs`; server boot with
  `PROOFPRESS_DATA_DIR` pointed at a temp dir serves books from there.
- Capacitor: `vite build` produces `dist/`; `cap add android` attempted
  where the SDK permits (this machine has no Android SDK — noted).
  **Acceptance (builder-check call):** config + generated `android/`
  project committed if generation succeeds without the SDK; export uses
  a plain anchor download and import a file input in the WebView
  (best-effort — native Filesystem/Share plugins are a follow-up, since
  WebView downloads may not persist on stock Android WebView).

## Builder-check decisions (owner, 2026-12-12)

1. **Phone model: hybrid.** Standalone on-device library (books copied
   in by import, editing, viewing the built book, export) works anywhere
   with no server; when a desktop server is reachable (LAN/VPN, URL in
   settings), the same app unlocks full engine tools. Direct
   on-device provider generation is a follow-up step, not v1.
2. **Trust model: trusted home network only.** Document
   `UI_HOST=0.0.0.0` with a clear warning; no auth/CORS/token in v1;
   never expose publicly. Keys sent to the user's own server per
   request, as today, is accepted.

Settled by the builder (marked above): data-dir mirroring (Q2),
report-only vault (Q4), width-based desktop-only labelling (Q5 trigger;
exhaustive scope follows Q1 above), Android scaffold acceptance (Q6).

## Deferred (explicitly not in this change)

- Async secure-vault bridge (Keychain/Keystore/safeStorage IPC) replacing
  the sync storage API — interface point is documented in `byok.js`.
- Electron-builder packaging/signing, Android SDK build, iOS on a Mac.
- Running build/check inside a phone webview.
