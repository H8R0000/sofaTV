const { existsSync } = require('node:fs')

const personal = process.env.SOFATV_PERSONAL === '1'
const preset = '../.local-bin/desktop-server.txt'
if (personal && !existsSync(preset)) throw Error('Нет локального адреса сервера')

module.exports = {
  appId: 'app.sofatv.desktop',
  publish: { provider: 'github', owner: 'H8R0000', repo: 'sofaTV', publishAutoUpdate: !personal },
  directories: { output: personal ? 'release' : 'release/public' },
  files: ['dist/main/**/*.js', '!dist/**/*.test.js', 'dist/windows/**/*', 'dist/assets/**/*'],
  extraResources: personal ? [{ from: preset, to: 'desktop-server.txt' }] : [],
  win: { icon: '../client/public/snow-owl.svg' },
  nsis: {
    artifactName: 'sofaTV-Setup.exe',
    oneClick: false,
    include: 'scripts/installer.nsh',
    installerLanguages: ['ru_RU'],
    language: '1049',
    allowElevation: false,
    perMachine: false,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    deleteAppDataOnUninstall: false
  }
}
