import type { Preferences } from './preferences.ts'
import { BrowserWindow, desktopCapturer, dialog, type Session, type Streams } from 'electron'
import { join } from 'node:path'
import { grants, saveGrants, streams, trusted, type Device } from './media.ts'

type SettingsActions = {
  theme: (viewer:BrowserWindow)=>string
  changeServer?: (viewer:BrowserWindow)=>void
  updates: ()=>void
  version: ()=>string|undefined
}

export function setupMedia(session: Session, file: string, settings:Preferences, actions:SettingsActions) {
  let active: BrowserWindow | undefined
  let origin = ''
  let prompting = false
  let approved: Device[] = []

  async function edit(viewer: BrowserWindow, requested: Device[], application=false) {
    if ((!application && viewer !== active) || prompting) return false
    prompting = true
    try {
      const next = await deviceDialog(viewer, viewer===active?origin:'', approved, requested,settings,application,actions)
      if (!next || viewer !== active) return false
      const revoked = approved.some(device => !next.includes(device))
      saveGrants(file, origin, next)
      approved = next
      if (revoked) viewer.reload()
      return true
    } catch {
      if (!viewer.isDestroyed()) dialog.showErrorBox('SofaTV', 'Не удалось сохранить настройки.')
      return false
    } finally {
      prompting = false
    }
  }

  session.setPermissionCheckHandler((contents, permission, url, details) => {
    if (!active || contents !== active.webContents || !trusted(origin, url, details.isMainFrame)) return false
    if (permission === 'media') return approved.some(device => device === details.mediaType)
    return permission === 'fullscreen' || permission === 'display-capture'
  })

  session.setPermissionRequestHandler(async (contents, permission, respond, details) => {
    const viewer = active
    if (!viewer || contents !== viewer.webContents || !trusted(origin, details.requestingUrl, details.isMainFrame))
      return respond(false)
    if (permission === 'fullscreen' || permission === 'display-capture') return respond(true)
    if (permission !== 'media' || !('mediaTypes' in details) || !details.mediaTypes?.length || prompting)
      return respond(false)
    const missing = details.mediaTypes.filter(device => !approved.includes(device))
    respond(!missing.length || await edit(viewer, missing))
  })

  session.setDisplayMediaRequestHandler(async (request, respond) => {
    const viewer = active
    if (!viewer || prompting || !request.userGesture || !request.videoRequested ||
        !trusted(origin, request.securityOrigin, request.frame === viewer.webContents.mainFrame))
      return respond(null)
    prompting = true
    let selection: Streams | null = null
    try {
      const result = await chooseSource(viewer, request.audioRequested, actions.theme(viewer))
      if (active === viewer && request.frame === viewer.webContents.mainFrame) selection = result
    } catch {
      if (active === viewer) dialog.showErrorBox('SofaTV', 'Не удалось получить список окон и экранов.')
    } finally {
      prompting = false
      respond(selection)
    }
  })

  return {
    settings: (viewer: BrowserWindow,application=false) => edit(viewer, [],application),
    activate(viewer: BrowserWindow, server: string) {
      active = viewer
      origin = server
      approved = grants(file, server)
      viewer.once('closed', () => {
        active = undefined
        approved = []
      })
    }
  }
}

async function deviceDialog(parent: BrowserWindow, origin: string, approved: Device[], requested: Device[],settings:Preferences,application:boolean,actions:SettingsActions) {
  const window = new BrowserWindow({
    parent, modal: requested.length>0, show: false, frame: false, resizable: false, transparent: true,
    width: 456, height: requested.length ? 300 : 406,
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      preload: join(import.meta.dirname, '../windows/devices/preload.cjs')
    }
  })
  const contents = window.webContents
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', event => event.preventDefault())
  const result = new Promise<Device[] | null>((resolve,reject) => {
    window.once('closed', () => resolve(null))
    if (!requested.length) {
      window.once('blur',()=>{if (!window.isDestroyed()) window.close()})
      contents.ipc.once('updates',()=>{
        window.destroy()
        actions.updates()
      })
      if (origin && actions.changeServer) contents.ipc.once('change-server',()=>{
        window.destroy()
        actions.changeServer?.(parent)
      })
    }
    contents.ipc.once('confirm', (_, audio: boolean, video: boolean,login:boolean,tray:boolean) => {
      if (!requested.length && typeof login==='boolean' && typeof tray==='boolean') {
        try {
          const current=settings.get()
          if (login!==current.login || tray!==current.tray) settings.save(login,tray)
        } catch (error) {
          reject(error)
          window.destroy()
          return
        }
      }
      const selected: Device[] = []
      if (audio === true) selected.push('audio')
      if (video === true) selected.push('video')
      resolve(!origin ? null : requested.length ? [...approved, ...requested] :
        selected.length===approved.length && selected.every(d=>approved.includes(d)) ? null : selected)
      window.destroy()
    })
  })
  try {
    await window.loadFile(join(import.meta.dirname, '../windows/devices/index.html'))
    contents.send('devices', origin, approved, requested,settings.get(),application,!!actions.changeServer,actions.version(),actions.theme(parent))
    window.show()
    return result
  } catch (error) {
    if (!window.isDestroyed()) window.destroy()
    throw error
  }
}

async function chooseSource(parent: BrowserWindow, audio: boolean, theme:string): Promise<Streams | null> {
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'], thumbnailSize: { width: 240, height: 135 }
  })
  if (parent.isDestroyed()) return null
  if (!sources.length) throw Error('No sources')
  const picker = new BrowserWindow({
    parent, modal: true, show: false, width: 780, height: 560, minWidth: 480, minHeight: 360,
    backgroundColor: '#171620',
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      preload: join(import.meta.dirname, '../windows/picker/preload.cjs')
    }
  })
  const contents = picker.webContents
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', event => event.preventDefault())
  const result = new Promise<Streams | null>(resolve => {
    picker.once('closed', () => resolve(null))
    contents.ipc.once('select', (_, index: number, enabled: boolean) => {
      resolve(streams(sources, index, audio, enabled))
      picker.destroy()
    })
  })
  try {
    await picker.loadFile(join(import.meta.dirname, '../windows/picker/index.html'))
    contents.send('sources', sources.map(source => ({
      name: source.name, image: source.thumbnail.toDataURL(), screen: source.id.startsWith('screen:')
    })), audio, theme)
    picker.show()
  } catch (error) {
    if (!picker.isDestroyed()) picker.destroy()
    throw error
  }
  return result
}
