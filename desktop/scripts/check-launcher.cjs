// Запуск после сборки Desktop через electron scripts/check-launcher.cjs.
const { app, BrowserWindow, Menu, protocol } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')

const profile = mkdtempSync(join(tmpdir(), 'sofatv-launcher-'))
app.setPath('userData', profile)
app.setPath('sessionData', profile)
writeFileSync(join(profile, 'server.txt'), 'https://first.example')

async function visibleWindow(prefix) {
  for (let i = 0; i < 100; i++) {
    const window = BrowserWindow.getAllWindows().find(w =>
      w.isVisible() && w.webContents.getURL().startsWith(prefix))
    if (window) return window
    await delay(50)
  }
  assert.fail('Не открылось окно ' + prefix)
}

app.whenReady().then(async () => {
  let resume
  const pending = new Promise(resolve => { resume = resolve })
  protocol.handle('https', async request => {
    await pending
    return new Response('<title>SofaTV</title>', {
      status: request.url.includes('offline.example') ? 503 : 200,
      headers: { 'Content-Type': 'text/html' }
    })
  })
  let serverMenu
  const build = Menu.buildFromTemplate
  Menu.buildFromTemplate = function (template) {
    const menu = build.call(this, template)
    if (template[0]?.label === 'Сервер') serverMenu = menu.items[0].submenu
    return menu
  }
  await import('../dist/main/index.js')
  const splash = await visibleWindow('file:')
  await delay(250)
  assert.ok(await splash.webContents.executeJavaScript(`document.querySelector('#status').offsetWidth > 0 &&
    document.querySelector('form').offsetWidth === 0 &&
    document.querySelector('canvas').getContext('2d').getImageData(118,72,1,1).data[0] === 199`))
  resume()
  let origin = 'https://first.example'
  for (const next of ['https://second.example', 'https://third.example', null]) {
    const viewer = await visibleWindow(origin)
    assert.equal(BrowserWindow.getAllWindows().length, 1, 'После подключения остаётся только кинозал')
    viewer.close()
    assert.ok(!viewer.isDestroyed() && !viewer.isVisible(), 'Кинозал скрыт в трее')
    app.emit('second-instance')
    assert.ok(viewer.isVisible(), 'Повторный запуск возвращает кинозал')
    if (!next) break
    serverMenu.items[0].click()
    const launcher = await visibleWindow('file:')
    const pid = launcher.webContents.getOSProcessId()
    assert.ok(viewer.isDestroyed())
    const run = script => launcher.webContents.executeJavaScript(script)
    assert.ok(await run('!!document.querySelector("canvas")?.getContext("2d").getImageData(132,70,1,1).data[3]'))
    assert.equal(await run('document.querySelector("input").value'), origin)
    assert.equal(await run('document.querySelector("input").readOnly'), false)
    if (origin === 'https://first.example') {
      await run('document.querySelector("input").value="https://offline.example"; document.querySelector("form").requestSubmit()')
      const errorVisible = () => run('document.querySelector("#change").offsetWidth > 0 && document.body.offsetHeight <= innerHeight+1')
      for (let i = 0; i < 60 && !await errorVisible(); i++) await delay(50)
      assert.ok(await errorVisible(), 'После ошибки подключения форма помещается в окне')
      await run('document.querySelector("#change").click()')
    }
    await run(`document.querySelector("input").value = "${next}"; document.querySelector("form").requestSubmit()`)
    origin = next
    await visibleWindow(origin)
    const running = () => app.getAppMetrics().some(p => p.pid === pid)
    for (let i = 0; i < 50 && running(); i++) await delay(50)
    assert.ok(!running(), 'Процесс окна подключения завершён')
  }
  console.log('Автоподключение и две смены сервера прошли без скрытых окон')
  app.exit(0)
}).catch(error => {
  console.error(error)
  app.exit(1)
})
