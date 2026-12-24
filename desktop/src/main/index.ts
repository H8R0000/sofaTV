import { app, BrowserWindow, dialog, ipcMain, Menu, session } from 'electron'
import { join } from 'node:path'
import { address, connect, startup } from './server.ts'
import { setupMedia } from './permissions.ts'
import { setupUpdates } from './update-window.ts'

const webPreferences = { sandbox: true, contextIsolation: true, nodeIntegration: false }

app.whenReady().then(start)

async function start() {
  app.setAppUserModelId('app.sofatv.desktop')
  Menu.setApplicationMenu(null)
  const media = setupMedia(session.defaultSession, join(app.getPath('userData'), 'permissions.json'))

  const file = join(app.getPath('userData'), 'server.txt')
  const launcher = new BrowserWindow({
    width: 500, height: 360, resizable: false, backgroundColor: '#171620',
    webPreferences: { ...webPreferences, preload: join(import.meta.dirname, '../windows/launcher/preload.cjs') }
  })
  launcher.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  launcher.webContents.on('will-navigate', event => event.preventDefault())
  launcher.on('closed', () => app.quit())
  let currentViewer: BrowserWindow | undefined
  let available: string | undefined
  const openUpdates = setupUpdates(version => {
    if (version === available) return
    available = version
    if (currentViewer) setMenu(currentViewer)
    launcher.webContents.send('version', version)
  })
  launcher.webContents.ipc.on('updates', openUpdates)

  function createViewer(origin: string) {
    const viewer = new BrowserWindow({
      width: 1280, height: 820, show: false, backgroundColor: '#171620', webPreferences
    })
    const contents = viewer.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', event => {
      if (URL.parse(event.url)?.origin !== origin) event.preventDefault()
    })
    contents.on('will-redirect', event => {
      if (event.isMainFrame && URL.parse(event.url)?.origin !== origin) event.preventDefault()
    })
    return viewer
  }

  function setMenu(viewer: BrowserWindow) {
    viewer.setMenu(Menu.buildFromTemplate([{
      label: 'Сервер',
      submenu: [{
        label: 'Сменить сервер', accelerator: 'Ctrl+Shift+S',
        click() {
          launcher.show()
          launcher.webContents.send('change')
          viewer.destroy()
        }
      }]
    }, {
      label: 'Настройки',
      submenu: [{ label: 'Микрофон и камера', click: () => media.settings(viewer) }]
    }, {
      label: available ? 'Обновление ' + available : 'Обновления',
      submenu: [{ label: 'Обновления sofaTV', click: openUpdates }]
    }]))
  }

  let busy = false
  ipcMain.handle('startup', event => {
    if (event.sender === launcher.webContents) {
      launcher.webContents.send('version', available)
      return startup(file, app.isPackaged
        ? join(process.resourcesPath, 'desktop-server.txt')
        : join(import.meta.dirname, '../../../.local-bin/desktop-server.txt'))
    }
  })
  ipcMain.handle('connect', async (event, value: string) => {
    if (event.sender !== launcher.webContents || busy || typeof value !== 'string') return 'invalid'
    busy = true
    let viewer: BrowserWindow | undefined
    const result = await connect(file, value, async origin => {
      const window = createViewer(origin)
      viewer = window
      const contents = window.webContents
      let status = 0
      contents.on('did-navigate', (_, _url, code) => { status = code })
      const timer = setTimeout(() => contents.stop(), 20000)
      try {
        await window.loadURL(origin)
        return { status, url: contents.getURL(), title: contents.getTitle() }
      } finally {
        clearTimeout(timer)
      }
    })
    busy = false
    if (!viewer || result === 'failed' || result === 'invalid') {
      viewer?.destroy()
      return result
    }
    media.activate(viewer, address(value)!)
    currentViewer = viewer
    setMenu(viewer)
    viewer.on('closed', () => {
      currentViewer = undefined
      if (!launcher.isDestroyed() && !launcher.isVisible()) launcher.destroy()
    })
    launcher.hide()
    viewer.show()
    if (result === 'unsaved') {
      void dialog.showMessageBox(viewer, { type: 'warning', message: 'Не удалось сохранить адрес сервера.' })
    }
    return result
  })
  await launcher.loadFile(join(import.meta.dirname, '../windows/launcher/index.html'))
}
