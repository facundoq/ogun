/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.facundoq.ogun',
  productName: 'Ogun Tools',
  directories: {
    output: 'dist',
    buildResources: 'assets',
  },
  files: [
    'build/**/*',
    'app/**/*',
    'generated/**/*',
    // `assets` is also the electron-builder `buildResources` directory, whose
    // contents are NOT packaged by default. Include it explicitly so the
    // splash screen (and any other runtime assets) ship in the app.
    'assets/**/*',
    'package.json',
    // Platform runtime + plugins, prepared by `capacitor-electron vendor`.
    { from: 'vendor/node_modules', to: 'node_modules' },
  ],
  linux: {
    category: 'Utility',
    icon: 'assets/icon-512.png',
    maintainer: 'Ogun Tools Contributors <contact@ogun.download>',
    syncDesktopName: true,
    target: ['AppImage', 'deb', 'flatpak'],
    artifactName: 'ogun-desktop-linux-${arch}.${ext}',
  },
  flatpak: {
    runtime: 'org.freedesktop.Platform',
    runtimeVersion: '24.08',
    sdk: 'org.freedesktop.Sdk',
    base: 'org.electronjs.Electron2.BaseApp',
    baseVersion: '24.08',
    useWaylandFlags: true,
    finishArgs: [
      // Display (native Wayland with X11 fallback) & Chromium IPC shared memory
      '--socket=wayland',
      '--socket=fallback-x11',
      '--share=ipc',
      // GPU / hardware acceleration
      '--device=dri',
      // Audio playback for audio/video tools
      '--socket=pulseaudio',
      // Desktop notifications
      '--talk-name=org.freedesktop.Notifications',
      // --share=network and --filesystem=home are intentionally omitted:
      // Flatpak denies network access at the kernel namespace level and uses
      // xdg-desktop-portal for explicit user-selected file open/save access.
    ],
  },
  win: {
    icon: 'assets/icon.ico',
    target: ['nsis', 'portable'],
  },
  mac: {
    category: 'public.app-category.utilities',
    icon: 'assets/icon.png',
    target: ['dmg', 'zip'],
    artifactName: 'ogun-desktop-macos-${arch}.${ext}',
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    artifactName: 'ogun-desktop-windows-${arch}-setup.${ext}',
  },
  portable: {
    artifactName: 'ogun-desktop-windows-${arch}-portable.${ext}',
  },
};
