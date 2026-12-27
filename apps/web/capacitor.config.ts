import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.facundoq.ogun',
  appName: 'Ogun Tools',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'automatic',
  },
  plugins: {
    App: {
      disableBackButtonHandler: true,
    },
  },
};

export default config;
