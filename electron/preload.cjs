/* The preload bridge: the renderer learns it is inside the desktop app
   (the keys tab labels its storage accordingly). Nothing else crosses —
   the cockpit talks to the local server over http, like it does in a
   browser, so there is no second API surface to keep in sync. */
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('__PROOFPRESS_APP__', 'electron');
contextBridge.exposeInMainWorld('proofpress', {
  platform: process.platform,
  versions: { electron: process.versions.electron, chrome: process.versions.chrome },
});
