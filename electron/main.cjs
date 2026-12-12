/* ==========================================================================
   electron/main.cjs  -  the desktop app shell
   --------------------------------------------------------------------------
   The desktop app is this Electron window plus the real Proofpress server
   running beside it: the shell spawns `src/server/index.mjs` under
   Electron's bundled Node (ELECTRON_RUN_AS_NODE), waits for its health
   endpoint, and loads the cockpit from it. Nothing is re-implemented —
   the window is a frame around the same engine the CLI runs.

   Books live in a writable data dir (userData/proofpress-data) that
   mirrors the repo layout: books/ (seeded with the starter on first
   launch), pages/, and a `src` junction back to the bundled code so the
   engine tools keep resolving assets exactly as they do in a checkout.
   The server finds it through PROOFPRESS_DATA_DIR.
   ========================================================================== */
const { app, BrowserWindow, dialog } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const HOST = '127.0.0.1';
const PORT = 5173;

const codeRoot = () => (app.isPackaged
  ? path.join(process.resourcesPath, 'app')
  : path.resolve(__dirname, '..'));
const dataRoot = () => path.join(app.getPath('userData'), 'proofpress-data');

function seedData(code, data) {
  fs.mkdirSync(path.join(data, 'books'), { recursive: true });
  fs.mkdirSync(path.join(data, 'pages'), { recursive: true });
  const link = path.join(data, 'src');
  if (!fs.existsSync(link)) {
    try {
      fs.symlinkSync(path.join(code, 'src'), link, process.platform === 'win32' ? 'junction' : 'dir');
    } catch {
      /* Without the mirror the cockpit still lists books; built pages
         would lose their engine stylesheets. Logged, not fatal. */
      console.warn('proofpress: could not create the src mirror in the data dir');
    }
  }
  const starterSrc = path.join(code, 'books', 'starter');
  const starterDst = path.join(data, 'books', 'starter');
  if (fs.existsSync(starterSrc) && !fs.existsSync(starterDst)) {
    fs.cpSync(starterSrc, starterDst, { recursive: true });
  }
}

async function waitForServer(url, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error(`the Proofpress server did not start within ${timeoutMs / 1000}s`);
    await new Promise((r) => setTimeout(r, 300));
  }
}

let serverChild = null;
let mainWindow = null;

async function startServer() {
  const code = codeRoot();
  const data = dataRoot();
  seedData(code, data);
  serverChild = spawn(process.execPath, [path.join(code, 'src', 'server', 'index.mjs')], {
    cwd: code,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      /* Packaged builds serve the pre-built cockpit from dist/ instead of
         booting a Vite dev server (which is a devDependency and not shipped). */
      ...(app.isPackaged ? { PROOFPRESS_STATIC_DIR: path.join(code, 'dist') } : {}),
      PROOFPRESS_DATA_DIR: data,
      UI_HOST: HOST,
      UI_PORT: String(PORT),
    },
    windowsHide: true,
  });
  serverChild.stdout?.pipe(process.stdout);
  serverChild.stderr?.pipe(process.stderr);
  serverChild.on('exit', (code) => {
    if (code !== 0 && mainWindow) {
      dialog.showErrorBox('Proofpress stopped', `The bundled server exited (${code}). See the terminal output for details.`);
    }
  });
  await waitForServer(`http://${HOST}:${PORT}/api/health`);
  return data;
}

app.whenReady().then(async () => {
  try {
    await startServer();
  } catch (e) {
    dialog.showErrorBox('Proofpress did not start', String(e && e.message ? e.message : e));
    app.quit();
    return;
  }
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    title: 'Proofpress',
    backgroundColor: '#15161d',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.loadURL(`http://${HOST}:${PORT}`);
  mainWindow.on('closed', () => { mainWindow = null; });
});

app.on('window-all-closed', () => {
  serverChild?.kill();
  app.quit();
});
app.on('before-quit', () => {
  serverChild?.kill();
});
