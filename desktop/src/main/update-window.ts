import { app, BrowserWindow, type ClientRequest } from 'electron'
import updater from 'electron-updater'
import type { ElectronHttpExecutor } from 'electron-updater/out/electronHttpExecutor.js'
import { join } from 'node:path'
import { createUpdates, releases, type UpdateState } from './updates.ts'

export function setupUpdates(onVersion: (version?: string) => void) {
  let window: BrowserWindow | undefined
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
    onVersion(state.version)
  })
  autoUpdater.on('download-progress', info => updates.progress(info.percent, info.transferred, info.total))
  autoUpdater.on('error', () => {
    if (updates.state.phase === 'installing') updates.fail()
  })

  function send(state: UpdateState) {
    window?.webContents.send('state', app.getVersion(), state)
  }

  async function open() {
    if (window) return window.focus()
    const panel = new BrowserWindow({
      width: 480, height: 335, show: false, resizable: false, backgroundColor: '#201b2d',
      webPreferences: {
        sandbox: true, contextIsolation: true, nodeIntegration: false,
        preload: join(import.meta.dirname, '../windows/updates/preload.cjs')
      }
    })
    window = panel
    panel.on('close', updates.cancel)
    panel.on('closed', () => { window = undefined })
    const contents = panel.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', event => event.preventDefault())
    contents.ipc.on('check', () => { if (app.isPackaged) void updates.check() })
    contents.ipc.on('install', () => { if (app.isPackaged) void updates.install() })
    contents.ipc.on('cancel', updates.cancel)
    await panel.loadFile(join(import.meta.dirname, '../windows/updates/index.html'))
    send(app.isPackaged ? updates.state : { phase: 'dev' })
    panel.show()
  }

  if (app.isPackaged) void updates.check()
  return open
}
