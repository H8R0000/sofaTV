const { app, BrowserWindow } = require('electron')
const { readFileSync, writeFileSync } = require('node:fs')
const { resolve } = require('node:path')

app.setPath('userData', resolve('dist/installer/render-profile'))
app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false })
  await win.loadURL('data:text/html,<canvas width="264" height="116"></canvas>')
  const scene = readFileSync('dist/assets/lake.js').toString('base64')
  const logo = readFileSync('dist/assets/snow-owl.svg').toString('base64')
  const images = await win.webContents.executeJavaScript(`(async () => {
    const { drawLake } = await import('data:text/javascript;base64,${scene}')
    const ctx = document.querySelector('canvas').getContext('2d')
    const sheet = document.createElement('canvas')
    sheet.width = 264 * 8
    sheet.height = 116 * 9
    for (let frame = 0; frame < 72; frame++) {
      drawLake(ctx, frame / 12, 'logo')
      sheet.getContext('2d').drawImage(ctx.canvas, frame % 8 * 264, Math.floor(frame / 8) * 116)
    }
    const lake = sheet.toDataURL()
    const icon = new Image()
    icon.src = 'data:image/svg+xml;base64,${logo}'
    await icon.decode()
    sheet.width = sheet.height = 88
    sheet.getContext('2d').drawImage(icon, 0, 0, 88, 88)
    return { lake, owl: sheet.toDataURL() }
  })()`)
  for (const [name, data] of Object.entries(images)) {
    writeFileSync('dist/installer/' + name + '.png', Buffer.from(data.split(',')[1], 'base64'))
  }
  app.exit(0)
}).catch(error => { console.error(error); app.exit(1) })
