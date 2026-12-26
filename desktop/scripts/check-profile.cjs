// После сборки клиента и Desktop. Сервер и устройства не нужны.
const { app, BrowserWindow, protocol } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync, readFileSync, writeFileSync, existsSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, extname } = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')

const profile = mkdtempSync(join(tmpdir(), 'sofatv-profile-'))
app.setPath('userData', profile)
app.setPath('sessionData', profile)
writeFileSync(join(profile, 'server.txt'), 'https://sofa.example')
const client = join(__dirname, '../../client/dist')
const types = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png', '.ttf':'font/ttf' }
const room = { self:'a', members:['a'], names:['Кот'], avatars:[0], movies:[], voice:[], state:{}, chat:[] }

async function waitFor(get) {
  for (let i=0; i<100; i++) {
    const result = await get()
    if (result) return result
    await delay(50)
  }
  assert.fail('Нет ожидаемого элемента или окна')
}

app.whenReady().then(async () => {
  const html = readFileSync(join(client, 'index.html'), 'utf8').replace('</head>', `<script>
    window.WebSocket = class {
      constructor() {
        window.setPeople = presence => this.onmessage?.({data:JSON.stringify({...${JSON.stringify(room)}, presence})})
        window.setMovie = () => this.onmessage?.({data:JSON.stringify({...${JSON.stringify(room)}, current:'1',
          movies:[{id:'1',title:'Test'}], state:{revision:1,position:0,playing:false,updatedAt:0},serverNow:0})})
        window.setVoice = voice => this.onmessage?.({data:JSON.stringify({...${JSON.stringify(room)}, voice})})
        setTimeout(() => window.setVoice([]))
      }
      close() {}
      send() {}
    }
  </script></head>`)
  protocol.handle('https', request => {
    const path = new URL(request.url).pathname
    if (path === '/') return new Response(html, {headers:{'Content-Type':'text/html'}})
    const type = types[extname(path)]
    if (!type || !existsSync(join(client,path))) return new Response(null,{status:404})
    return new Response(readFileSync(join(client,path)),{headers:{'Content-Type':type}})
  })
  await import('../dist/main/index.js')
  const viewer = await waitFor(() => BrowserWindow.getAllWindows().find(w => w.isVisible() && w.webContents.getURL().startsWith('https:')))
  const run = script => viewer.webContents.executeJavaScript(script)
  await waitFor(() => run('!!document.querySelector(".profile")'))
  assert.equal(await run('document.querySelector(".profile").textContent'), 'Кот')
  const message = () => run('document.querySelector(".navVoice")?.textContent')
  const first = await message()
  const brand = await run('[document.title,document.querySelector(".brand").textContent]')
  await run('window.setPeople([{id:"a",name:"Кот",status:"library"}])')
  await waitFor(() => run('document.querySelector(".presencePanel canvas")?.offsetWidth > 0'))
  const pixel = () => run('document.querySelector(".lake").getContext("2d").getImageData(144,72,1,1).data[0]')
  const single = await pixel()
  await run('window.setPeople([{id:"a",name:"Кот",status:"library"},{id:"b",name:"Лиса",status:"online"}])')
  await waitFor(async () => await pixel() !== single)
  await run('document.querySelector(".presencePanel button").click()')
  await waitFor(() => run('!document.querySelector(".lake")'))
  await run('document.querySelector(".presencePanel button").click()')
  const loaded = require('node:events').once(viewer.webContents, 'did-finish-load')
  viewer.reload()
  await loaded
  const next = await waitFor(message)
  const messages = ['😔Тут пусто…', '🥺Тебя тут не хватает', '😿Диван скучает', '😢Попкорну одиноко']
  assert.ok(messages.includes(first) && messages.includes(next))
  assert.notEqual(next, first)
  await run('window.setVoice(["a"])')
  await waitFor(() => run('!!document.querySelector(".navVoice .person")'))
  assert.equal(await run('document.querySelector(".navVoice").textContent'), 'Кот')
  await run('window.setVoice([])')
  await waitFor(() => run('!!document.querySelector(".emptyCall")'))
  assert.equal(await message(), next)
  await run('document.querySelector("button[data-settings]").click()')
  await delay(100)
  assert.equal(viewer.getChildWindows().length, 0, 'Скрипт страницы не может открыть настройки')
  for (const compact of [false, true]) {
    if (compact) await run('document.querySelector(".navHead button").click()')
    await waitFor(() => run('document.querySelector(".navigation").classList.contains("compact") === ' + compact))
    if (compact) assert.ok(await run('document.querySelector(".emptyCall").title.length > 0'))
    const point = await run(`(() => {
      const gear = document.querySelector('button[data-settings]')
      const rect = gear.getBoundingClientRect()
      return {x:Math.floor(rect.x+rect.width/2),y:Math.floor(rect.y+rect.height/2)}
    })()`)
    viewer.focus()
    for (const type of ['mouseDown','mouseUp']) viewer.webContents.sendInputEvent({type,button:'left',clickCount:1,...point})
    const panel = await waitFor(() => viewer.getChildWindows().find(w => w.isVisible()))
    assert.ok(await panel.webContents.executeJavaScript('!document.querySelector("#application").hidden && !document.querySelector("#devicesTab").hidden'))
    panel.close()
    assert.equal(await run('location.hash'), '')
  }
  await run('delete document.documentElement.dataset.sofaSettings')
  assert.equal(await run('document.querySelector("button[data-settings]").offsetWidth'), 0, 'В браузере нет кнопки Desktop')
  await run('document.querySelector(".profile").click()')
  await waitFor(() => run('!!document.querySelector("#viewerName")'))
  assert.ok(await run('!document.querySelector(".settings").textContent.includes(location.host)'))
  await run('document.querySelector(".navHead button").click()')
  await waitFor(() => run('document.querySelector(".profile svg").getBoundingClientRect().width > 0'))
  await run('document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))')
  await run(`window.setMovie(); location.hash='/room/main'`)
  await waitFor(() => run('!!document.querySelector(".roomLayout video")'))
  const full = script => viewer.webContents.executeJavaScript(script, true)
  await full('document.querySelector(".roomLayout").requestFullscreen()')
  await waitFor(() => run('!!document.fullscreenElement'))
  const width = () => run('document.querySelector(".roomPanel").offsetWidth')
  const before = await width()
  assert.ok(before > 0)
  const toggle = label => run(`document.querySelector('button[title="${label}"]')?.click()`)
  assert.ok(await run(`!!document.querySelector('button[title="Скрыть панель"]')`))
  await toggle('Скрыть панель')
  await waitFor(async () => await width() === 0)
  assert.ok(await run('document.querySelector(".stage").offsetWidth === document.fullscreenElement.clientWidth'))
  await toggle('Показать панель')
  await waitFor(async () => await width() === before)
  await toggle('Скрыть панель')
  await waitFor(async () => await width() === 0)
  await run('document.exitFullscreen()')
  await waitFor(async () => await width() > 0)
  await full('document.querySelector(".roomLayout").requestFullscreen()')
  await waitFor(async () => await width() === before)
  assert.ok(await run(`!!document.querySelector('button[title="Скрыть панель"]')`))
  await run('document.exitFullscreen()')
  assert.deepEqual(brand, ['SofaTV · Кинозал', 'SofaTV'])
  console.log('Профиль, настройки Desktop и скрытие панели в полном экране проверены')
  app.quit()
}).catch(error => {
  console.error(error)
  app.exit(1)
})
