import { registerPlugin } from '@capacitor/core';
import type { OgunNativePlugin } from './definitions';

const OgunNative = registerPlugin<OgunNativePlugin>('OgunNative', {
  web: () => import('./web').then((m) => new m.OgunNativeWeb()),
});

export * from './definitions';
export { OgunNative };
