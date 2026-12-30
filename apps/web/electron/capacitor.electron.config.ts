import { join } from 'node:path';
import { BrowserWindow, Menu, session } from 'electron';
import { defineConfig } from '@capawesome/capacitor-electron/config';

let preloadRegistered = false;

export default defineConfig({
  window: {
    width: 1280,
    height: 840,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#09090B',
  },
  csp: {
    policy:
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'self'; form-action 'self';",
  },
  splashScreen: {
    path: 'assets/splash.html',
    width: 400,
    height: 280,
    backgroundColor: '#09090B',
    minimumDurationMs: 0,
  },
  hooks: {
    windowFactory(options) {
      if (!preloadRegistered) {
        preloadRegistered = true;
        const preloadPath = join(__dirname, 'preload.js');
        if (typeof session.defaultSession.registerPreloadScript === 'function') {
          session.defaultSession.registerPreloadScript({ type: 'frame', filePath: preloadPath });
        }
      }
      const isMac = process.platform === 'darwin';
      if (!isMac) {
        Menu.setApplicationMenu(null);
      }
      const win = new BrowserWindow({
        ...options,
        autoHideMenuBar: !isMac,
      });
      if (!isMac) {
        win.setMenuBarVisibility(false);
        win.removeMenu();
      }
      return win;
    },
  },
});
