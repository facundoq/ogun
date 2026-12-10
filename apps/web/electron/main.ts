import { createCapacitorElectronApp } from '@capawesome/capacitor-electron';

import config from './capacitor.electron.config';
import { installOgunNativeBridge } from './nativeBridge';

installOgunNativeBridge();
createCapacitorElectronApp(config);
