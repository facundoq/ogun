import { defineConfig } from '@capawesome/capacitor-electron/config';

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
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self' blob: data: https://api.ipify.org; object-src 'none'; base-uri 'self'; form-action 'self';",
  },
  splashScreen: {
    path: 'assets/splash.html',
    width: 400,
    height: 280,
    backgroundColor: '#09090B',
    minimumDurationMs: 0,
  },
});
