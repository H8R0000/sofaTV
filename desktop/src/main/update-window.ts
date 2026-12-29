import { app, BrowserWindow, Notification, type ClientRequest } from 'electron'
import updater from 'electron-updater'
import type { ElectronHttpExecutor } from 'electron-updater/out/electronHttpExecutor.js'
import { join } from 'node:path'
import { createUpdates, releases, type UpdateState } from './updates.ts'

export function setupUpdates(onVersion: (version?: string) => void, theme = () => 'snow') {
  let window: BrowserWindow | undefined
  let notice: Notification | undefined
  const { autoUpdater } = updater
  autoUpdater.allowDowngrade = false
  autoUpdater.allowPrerelease = false
  autoUpdater.disableWebInstaller = true
  autoUpdater.disableDifferentialDownload = true
  // electron-updater 6.8.11 cancels its promise but leaves the download socket open.
  const { httpExecutor } = autoUpdater as typeof autoUpdater & { httpExecutor: ElectronHttpExecutor }
  const createRequest = httpExecutor.createRequest.bind(httpExecutor)
  let download: ClientRequest | undefined
  httpExecutor.createRequest = (options, callback) => {
    const request = createRequest(options, callback)
    if (updates.state.phase === 'downloading') download = request
    return request
  }
  const updates = createUpdates(autoUpdater, releases, state => {
    if (state.phase === 'cancelled') download?.abort()
    if (state.phase !== 'downloading') download = undefined
    send(state)
    if (state.phase !== 'ready') {
      notice?.close()
      notice = undefined
    }
    onVersion(state.phase === 'ready' ? state.version : undefined)
    if (state.phase === 'ready' && (!window?.isVisible() || window.isMinimized()) && Notification.isSupported()) {
      notice = new Notification({
        title: 'Обновление SofaTV ' + state.version + ' готово',
        body: 'Обновить приложение сейчас?',
        silent: true
      })
      notice.on('click', () => { void open() })
      notice.show()
    }
  })
  autoUpdater.on('download-progress', info => updates.progress(info.percent, info.transferred, info.total))
  autoUpdater.on('error', () => {
    if (updates.state.phase === 'installing') updates.fail()
  })

  function send(state: UpdateState) {
    window?.webContents.send('state', app.getVersion(), state, theme())
  }

  async function open() {
    if (window) {
      send(app.isPackaged ? updates.state : { phase: 'dev' })
      if (window.isMinimized()) window.restore()
      return window.focus()
    }
    const panel = new BrowserWindow({
      width: 420, height: 150, useContentSize: true, show: false, resizable: false, backgroundColor: '#151f40',
      webPreferences: {
        sandbox: true, contextIsolation: true, nodeIntegration: false,
        preload: join(import.meta.dirname, '../windows/updates/preload.cjs')
      }
    })
    window = panel
    panel.on('closed', () => { window = undefined })
    const contents = panel.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', event => event.preventDefault())
    contents.ipc.on('content-height', (_, height: number) => {
      if (panel.isDestroyed()) return
      if (Number.isInteger(height) && height > 0 && height <= 600) panel.setContentSize(420, height)
    })
    contents.ipc.on('check', () => { if (app.isPackaged) void updates.check() })
    contents.ipc.on('install', (_, version: string) => { if (app.isPackaged) updates.install(version) })
    contents.ipc.on('cancel', updates.cancel)
    await panel.loadFile(join(import.meta.dirname, '../windows/updates/index.html'))
    send(app.isPackaged ? updates.state : { phase: 'dev' })
    panel.show()
  }

  if (app.isPackaged) {
    const check = () => { void updates.check(true) }
    check()
    const timer = setInterval(check, 30 * 60 * 1000)
    app.once('before-quit', () => clearInterval(timer))
  }
  return open
}
