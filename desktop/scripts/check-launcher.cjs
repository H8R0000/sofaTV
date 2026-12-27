// После сборки Desktop: electron scripts/check-launcher.cjs [--tray] [--timeout | --cancel]
const { app, BrowserWindow, protocol } = require('electron')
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
  const tray = process.argv.includes('--tray')
  const timeout = process.argv.includes('--timeout')
  const cancel = process.argv.includes('--cancel')
  let stalled = timeout || cancel
  let attempts = 0
  let resume
  const pending = new Promise(resolve => { resume = resolve })
  protocol.handle('https', async request => {
    await pending
    if (request.url === 'https://first.example/') {
      attempts++
      if (attempts === 1) return Response.error()
      if (stalled) return new Promise(() => {})
    }
    return new Response('<title>SofaTV</title>', {
      status: request.url.includes('offline.example') ? 503 : 200,
      headers: { 'Content-Type': 'text/html' }
    })
  })
  await import('../dist/main/index.js')
  const splash = await visibleWindow('file:')
  const [lateResize] = splash.webContents.ipc.listeners('content-height')
  await delay(250)
  assert.ok(await splash.webContents.executeJavaScript(`document.querySelector('#status').offsetWidth > 0 &&
    document.querySelector('form').offsetWidth === 0 &&
    document.querySelector('canvas').getContext('2d').getImageData(118,72,1,1).data[0] === 199`))
  resume()
  const waiting = () => splash.webContents.executeJavaScript(`
    document.body.innerText.includes('Попытка 2') && document.querySelector('form').offsetWidth === 0 &&
    document.body.offsetHeight <= innerHeight + 1`)
  for (let i = 0; i < 40 && !await waiting(); i++) await delay(50)
  assert.ok(await waiting(), 'После первой ошибки виден отсчёт до второй попытки')
  assert.equal(BrowserWindow.getAllWindows().length, 1)
  if (stalled) {
    const run = script => splash.webContents.executeJavaScript(script)
    if (cancel) {
      for (let i = 0; i < 140 && attempts < 2; i++) await delay(50)
      assert.equal(attempts, 2)
      await run('document.querySelector("#cancel").click()')
    }
    const ready = () => run('document.querySelector("form").offsetWidth > 0 && !document.querySelector("form button").disabled')
    for (let i = 0; i < (cancel ? 40 : 1300) && !await ready(); i++) await delay(50)
    assert.ok(await ready(), 'После отмены или таймаута форма доступна')
    assert.equal(await run('document.querySelector("input").readOnly'), !cancel)
    assert.equal(BrowserWindow.getAllWindows().length, 1)
    stalled = false
    await run('document.querySelector("form").requestSubmit()')
  }
  for (let i = 0; i < 140 && !splash.isDestroyed(); i++) await delay(50)
  assert.ok(splash.isDestroyed(), 'После восстановления сети заставка закрылась')
  assert.doesNotThrow(() => lateResize({}, 350))
  if (!timeout && !cancel) assert.equal(attempts, 2)
  if (tray && !timeout && !cancel) {
    assert.ok(!BrowserWindow.getAllWindows().some(w => w.isVisible()), 'Автозапуск оставил кинозал в трее')
    app.emit('second-instance')
  }
  let origin = 'https://first.example'
  for (const next of ['https://second.example', 'https://third.example', null]) {
    const viewer = await visibleWindow(origin)
    assert.equal(BrowserWindow.getAllWindows().length, 1, 'После подключения остаётся только кинозал')
    viewer.close()
    assert.ok(!viewer.isDestroyed() && !viewer.isVisible(), 'Кинозал скрыт в трее')
    app.emit('second-instance')
    assert.ok(viewer.isVisible(), 'Повторный запуск возвращает кинозал')
    if (!next) break
    assert.equal(viewer.isMenuBarVisible(),false,'Верхнее меню убрано')
    viewer.webContents.sendInputEvent({type:'keyDown',keyCode:'S',modifiers:['control','shift']})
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
