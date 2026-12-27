// Локальный тест с фиктивным релизом. Не запускает установщик.
const { app, BrowserWindow, Notification } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { createHash } = require('node:crypto')
const { createServer } = require('node:http')
const { setTimeout: delay } = require('node:timers/promises')

const profile = mkdtempSync(join(tmpdir(), 'sofatv-update-'))
app.setPath('userData', profile)
app.setPath('sessionData', profile)
app.on('window-all-closed', () => {})
app.getVersion = () => '0.9.0'
Object.defineProperty(app, 'isPackaged', {value:true})
const data = Buffer.from('SofaTV test')
const hash = createHash('sha512').update(data).digest('base64')
let finish, notice, installs = 0, downloads = 0
const server = createServer((req, res) => {
  if (req.url.startsWith('/latest.yml')) return res.end(
    'version: 0.10.0\nfiles:\n  - url: sofaTV-Setup.exe\n    sha512: ' + hash + '\npath: sofaTV-Setup.exe\nsha512: ' + hash + '\n')
  if (!req.url.startsWith('/sofaTV-Setup.exe')) return res.writeHead(404).end()
  downloads++
  res.writeHead(200, {'Content-Length':data.length})
  if (downloads === 1) return res.end(Buffer.alloc(data.length))
  res.write(data.subarray(0, 1))
  finish = () => res.end(data.subarray(1))
})
async function waitFor(get) {
  for (let i=0; i<150; i++) {
    const result = await get()
    if (result) return result
    await delay(50)
  }
  assert.fail('Не дождались ' + get)
}

app.whenReady().then(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const { autoUpdater } = require('electron-updater')
  const config = join(profile, 'app-update.yml')
  writeFileSync(config, 'updaterCacheDirName: sofatv-test-' + Date.now() + '\n')
  autoUpdater.updateConfigPath = config
  autoUpdater.logger = null
  const setFeed = autoUpdater.setFeedURL.bind(autoUpdater)
  autoUpdater.setFeedURL = () => setFeed({provider:'generic', url:'http://127.0.0.1:' + server.address().port + '/'})
  autoUpdater.quitAndInstall = (silent, restart) => { assert.ok(silent && restart); installs++ }
  global.fetch = async () => Response.json([{tag_name:'v0.10.0', assets:[{name:'sofaTV-Setup.exe'}, {name:'latest.yml'}]}])
  Notification.isSupported = () => true
  Notification.prototype.show = function () { notice = this }
  const { setupUpdates } = await import('../dist/main/update-window.js')
  const open = setupUpdates(() => {})
  const panel = () => BrowserWindow.getAllWindows()[0]
  const ui = script => panel().webContents.executeJavaScript(script)
  async function checkLayout(phase) {
    await ui('document.fonts.ready.then(() => true)')
    await delay(200)
    const [width,height,bottom,overflow] = await ui(`[innerWidth,innerHeight,
      innerHeight-document.querySelector('footer').getBoundingClientRect().bottom,
      document.documentElement.scrollWidth>innerWidth || document.documentElement.scrollHeight>innerHeight]`)
    console.log(phase, width, height, bottom)
    assert.ok(!overflow && bottom >= 12 && bottom <= 24, 'Проверка отступа под кнопками')
  }
  await open()
  await waitFor(() => ui("document.querySelector('h1').textContent.includes('Не удалось')"))
  assert.equal(notice, undefined)
  await checkLayout('error')
  panel().webContents.send('state', '0.11.2', {phase:'current'})
  await checkLayout('current')
  panel().webContents.send('state', '0.11.2', {phase:'error'})
  await ui("document.querySelector('#action').click()")
  await waitFor(() => finish)
  await checkLayout('downloading')
  const [lateResize] = panel().webContents.ipc.listeners('content-height')
  panel().close()
  await waitFor(() => !panel())
  // ResizeObserver мог отправить высоту перед самым закрытием окна.
  assert.doesNotThrow(() => lateResize({}, 180))
  finish()
  await waitFor(() => notice)
  assert.equal(notice.silent, true)
  assert.equal(panel(), undefined)
  notice.emit('click')
  await waitFor(() => panel()?.isVisible())
  await checkLayout('ready')
  await ui("document.querySelector('#close').click()")
  await waitFor(() => !panel())
  assert.equal(installs, 0)
  await open()
  await ui("document.querySelector('#action').click()")
  await waitFor(() => installs === 1)
  assert.equal(downloads, 2)
  console.log('Повреждённый файл отклонён. Фоновая загрузка, уведомление, отсрочка и подтверждение проверены.')
  app.exit(0)
}).catch(error => {
  console.error(error)
  app.exit(1)
})
