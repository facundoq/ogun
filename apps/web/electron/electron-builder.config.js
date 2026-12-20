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
    icon: 'assets/icon.png',
    maintainer: 'Ogun Tools Contributors <contact@ogun.download>',
    syncDesktopName: true,
    target: ['AppImage', 'deb'],
    artifactName: 'ogun-desktop-linux-${arch}.${ext}',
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
