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
  protocol.handle('https', () => new Response('<title>sofaTV</title>', {
    headers: { 'Content-Type': 'text/html' }
  }))
  let serverMenu
  const build = Menu.buildFromTemplate
  Menu.buildFromTemplate = function (template) {
    const menu = build.call(this, template)
    if (template[0]?.label === 'Сервер') serverMenu = menu.items[0].submenu
    return menu
  }
  await import('../dist/main/index.js')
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
    assert.equal(await run('document.querySelector("input").value'), origin)
    assert.equal(await run('document.querySelector("input").readOnly'), false)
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
