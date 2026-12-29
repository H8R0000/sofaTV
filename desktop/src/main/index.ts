import { app, BrowserWindow, dialog, Menu, nativeImage, screen, session, Tray } from 'electron'
import { preferences, shouldHide } from './preferences.ts'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { address, autoConnect, connect, startup, developmentOrigin, loadTimeout } from './server.ts'
import { setupMedia } from './permissions.ts'
import { setupUpdates } from './update-window.ts'

const webPreferences = { sandbox: true, contextIsolation: true, nodeIntegration: false }

const local = developmentOrigin(app.isPackaged, process.argv)
if (app.isPackaged || local) {
  const profile=join(app.getPath('appData'),local ? 'SofaTV Local Dev' : 'sofaTV Desktop')
  mkdirSync(profile,{recursive:true})
  app.setPath('userData',profile)
  app.setPath('sessionData',profile)
}
if (!app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(start)

async function start() {
  app.setAppUserModelId('app.sofatv.desktop')
  Menu.setApplicationMenu(null)
  const installed=app.isPackaged && process.platform==='win32'
  const loginName='SofaTV'
  if (installed && app.getLoginItemSettings().launchItems.some(item=>item.name==='sofaTV Desktop')) {
    app.setLoginItemSettings({name:'sofaTV Desktop',openAtLogin:false})
  }
  function register(enabled:boolean) {
    if (installed) app.setLoginItemSettings({name:loginName,openAtLogin:enabled,enabled,args:['--tray']})
  }
  const settings=preferences(join(app.getPath('userData'),installed?'preferences.json':'preferences-dev.json'),register)
  if (installed && settings.get().login && !app.getLoginItemSettings().launchItems.some(item=>item.name===loginName)) {
    register(true)
  }
  const themes=new WeakMap<BrowserWindow,string>()
  const viewerTheme=(viewer?:BrowserWindow)=>(viewer && themes.get(viewer)) ?? 'snow'
  const media = setupMedia(session.defaultSession, join(app.getPath('userData'), 'permissions.json'),settings,{
    theme:viewerTheme,
    changeServer:local ? undefined : changeServer,
    updates:()=>void openUpdates(),
    version:()=>available
  })
  let quitting=false
  let hidden=process.argv.includes('--tray')
  let tray:Tray|undefined
  app.on('before-quit',()=>{quitting=true})
  app.on('will-quit',()=>tray?.destroy())

  const file = join(app.getPath('userData'), 'server.txt')
  let launcher: BrowserWindow | undefined
  let currentViewer: BrowserWindow | undefined
  function restore() {
    hidden=false
    const window=currentViewer ?? launcher
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  }
  function handleClose(window:BrowserWindow) {
    window.on('query-session-end',()=>{quitting=true})
    window.on('close',event=>{
      if (!shouldHide(settings.get().tray,!!tray,quitting)) return
      event.preventDefault()
      hidden=true
      window.hide()
    })
  }
  app.on('second-instance',restore)
  function createTray(window:BrowserWindow,data:string) {
    const icon=nativeImage.createFromDataURL(data)
    if (icon.isEmpty()) throw new Error('Empty tray icon')
    window.setIcon(icon)
    if (tray) return
    tray=new Tray(icon)
    tray.setToolTip('SofaTV')
    tray.on('click',restore)
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:'Открыть',click:restore},
      {label:'Обновления',click:openUpdates},
      {label:'Настройки',click:()=>{
        restore()
        const target=currentViewer ?? launcher
        if (target) void media.settings(target,true)
      }},
      {type:'separator'},
      {label:'Выйти',click:()=>app.quit()}
    ]))
  }
  let available: string | undefined
  const openUpdates = setupUpdates(version => {
    if (version === available) return
    available = version
    launcher?.webContents.send('version', version)
  }, () => viewerTheme(currentViewer))

  function createViewer(origin: string) {
    const windows=process.platform==='win32'
    const controls={color:'#00000000',symbolColor:'#fff7fd',height:30}
    const viewer = new BrowserWindow({
      width: 1280, height: 820, show: false, backgroundColor: '#0a1130',
      titleBarStyle:windows ? 'hidden' : 'default',
      titleBarOverlay:windows ? controls : false,
      webPreferences:{...webPreferences,preload:join(import.meta.dirname,'../windows/viewer/preload.cjs')}
    })
    const contents = viewer.webContents
    let previous:{bounds:Electron.Rectangle,maximized:boolean}|undefined
    function leaveMini() {
      if (!previous || viewer.isDestroyed()) return
      viewer.setAlwaysOnTop(false)
      viewer.setBounds(previous.bounds)
      if (previous.maximized) viewer.maximize()
      previous=undefined
    }
    contents.on('did-start-navigation',details=>{
      if (details.isMainFrame && !details.isSameDocument) leaveMini()
    })
    contents.on('render-process-gone',leaveMini)
    contents.on('before-input-event',(event,input)=>{
      if (!local && input.type==='keyDown' && input.code==='KeyS' && input.control && input.shift &&
          !input.alt && !input.meta && !input.isAutoRepeat && viewer===currentViewer) {
        event.preventDefault()
        changeServer(viewer)
      }
    })
    function fromViewer(event: Electron.IpcMainEvent) {
      return viewer===currentViewer && event.senderFrame===contents.mainFrame &&
        URL.parse(contents.getURL())?.origin===origin
    }
    // Первая тема приходит при загрузке страницы, до назначения currentViewer.
    contents.ipc.on('viewer-theme',(event,theme)=>{
      if (event.senderFrame!==contents.mainFrame || URL.parse(contents.getURL())?.origin!==origin) return
      if (typeof theme!=='string' || !['classic','blueberry','aurora','lagoon','mandarin','sakura','snow'].includes(theme)) return
      themes.set(viewer,theme)
      if (windows) viewer.setTitleBarOverlay({symbolColor:theme==='sakura' ? '#321f34' : controls.symbolColor})
    })
    contents.ipc.on('open-settings',event=>{
      if (fromViewer(event)) void media.settings(viewer,true)
    })
    contents.ipc.on('mini-view',(event,enabled)=>{
      if (!fromViewer(event)) return
      if (!enabled) return leaveMini()
      if (previous) return
      const area=screen.getDisplayMatching(viewer.getBounds()).workArea
      previous={bounds:viewer.getNormalBounds(),maximized:viewer.isMaximized()}
      if (previous.maximized) viewer.unmaximize()
      viewer.setBounds({width:448,height:284,x:area.x+area.width-468,y:area.y+area.height-304})
      viewer.setAlwaysOnTop(true)
    })
    contents.on('page-title-updated',event=>event.preventDefault())
    viewer.setTitle('SofaTV')
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', event => {
      if (URL.parse(event.url)?.origin !== origin) event.preventDefault()
    })
    contents.on('will-redirect', event => {
      if (event.isMainFrame && URL.parse(event.url)?.origin !== origin) event.preventDefault()
    })
    return viewer
  }

  function changeServer(viewer: BrowserWindow) {
    if (viewer!==currentViewer || launcher) return
    void openLauncher(new URL(viewer.webContents.getURL()).origin)
    viewer.destroy()
  }

  function openLauncher(currentOrigin?: string) {
    const window = new BrowserWindow({
      width: 528, height: 296, useContentSize:true, show:false, resizable: false, backgroundColor: '#151f40',
      webPreferences: { ...webPreferences, preload: join(import.meta.dirname, '../windows/launcher/preload.cjs') }
    })
    launcher = window
    let connection: AbortController | undefined
    let automatic: string | undefined
    handleClose(window)
    window.on('closed', () => {
      connection?.abort()
      launcher = undefined
      if (!currentViewer && !quitting) app.quit()
    })
    const contents = window.webContents
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', event => event.preventDefault())
    contents.ipc.on('updates', openUpdates)
    contents.ipc.on('content-height', (_, height: number) => {
      if (window.isDestroyed()) return
      if (Number.isInteger(height) && height >= 260 && height <= 640) window.setContentSize(528, height)
    })
    contents.ipc.handle('startup', (_,icon:string) => {
      try {
        createTray(window,icon)
      } catch {
        hidden=false
        tray?.destroy()
        tray=undefined
      }
      const initial = currentOrigin ? { value: currentOrigin, auto: false } : startup(file, app.isPackaged
        ? join(process.resourcesPath, 'desktop-server.txt')
        : join(import.meta.dirname, '../../../.local-bin/desktop-server.txt'))
      if (initial.auto) automatic = initial.value
      if (!hidden) window.show()
      else if (initial.auto) window.showInactive()
      contents.send('version', available)
      return initial
    })
    contents.ipc.on('cancel-connect', () => {
      hidden = false
      connection?.abort()
    })
    contents.ipc.handle('connect', async (_, value: string) => {
      if (connection || typeof value !== 'string') return 'invalid'
      const auto = value === automatic
      automatic = undefined
      connection = new AbortController()
      const { signal } = connection
      try {
        if (!auto) {
          hidden = false
          return await openViewer(window, value, signal, loadTimeout)
        }
        return await autoConnect(signal,
          timeout => openViewer(window, value, signal, timeout),
          (number, delay) => contents.send('retry', number, delay))
      } finally {
        connection = undefined
      }
    })
    return window.loadFile(join(import.meta.dirname, '../windows/launcher/index.html'))
  }

  async function openViewer(source: BrowserWindow, value: string, signal: AbortSignal, timeout: number) {
    let viewer: BrowserWindow | undefined
    const result = await connect(file, value, async origin => {
      const window = createViewer(origin)
      viewer = window
      const contents = window.webContents
      let status = 0
      contents.on('did-navigate', (_, _url, code) => { status = code })
      const stop = () => contents.stop()
      const timer = setTimeout(stop, timeout)
      signal.addEventListener('abort', stop)
      try {
        await window.loadURL(origin)
        signal.throwIfAborted()
        return { status, url: contents.getURL(), title: contents.getTitle() }
      } finally {
        clearTimeout(timer)
        signal.removeEventListener('abort', stop)
      }
    })
    if (source.isDestroyed() || !viewer || result === 'failed' || result === 'invalid') {
      viewer?.destroy()
      return result
    }
    media.activate(viewer, address(value)!)
    currentViewer = viewer
    handleClose(viewer)
    viewer.on('closed', () => {
      currentViewer = undefined
      if (!launcher && !quitting) app.quit()
    })
    source.destroy()
    if (!hidden) viewer.show()
    if (result === 'unsaved') {
      void dialog.showMessageBox(viewer, { type: 'warning', message: 'Не удалось сохранить адрес сервера.' })
    }
    return result
  }
  if (local) {
    const viewer = createViewer(local)
    currentViewer = viewer
    media.activate(viewer, local)
    process.once('message', message => {
      if (message === 'restart') app.quit()
    })
    viewer.on('closed', () => app.quit())
    try {
      await viewer.loadURL(local)
      viewer.setTitle('SofaTV · Разработка')
      viewer.show()
    } catch (error) {
      console.error(error)
      app.exit(1)
    }
  } else await openLauncher()
}
