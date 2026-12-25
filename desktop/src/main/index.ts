import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, screen, session, Tray } from 'electron'
import { preferences, shouldHide } from './preferences.ts'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { address, connect, startup } from './server.ts'
import { setupMedia } from './permissions.ts'
import { setupUpdates } from './update-window.ts'

const webPreferences = { sandbox: true, contextIsolation: true, nodeIntegration: false }

// Keep the existing Electron profile, including cookies and device permissions.
if (app.isPackaged) {
  const profile=join(app.getPath('appData'),'sofaTV Desktop')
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
  const media = setupMedia(session.defaultSession, join(app.getPath('userData'), 'permissions.json'),settings)
  let quitting=false
  let hidden=installed && process.argv.includes('--tray')
  let tray:Tray|undefined
  app.on('before-quit',()=>{quitting=true})
  app.on('will-quit',()=>tray?.destroy())

  const file = join(app.getPath('userData'), 'server.txt')
  const launcher = new BrowserWindow({
    width: 500, height: 360, show:false, resizable: false, backgroundColor: '#171620',
    webPreferences: { ...webPreferences, preload: join(import.meta.dirname, '../windows/launcher/preload.cjs') }
  })
  launcher.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  launcher.webContents.on('will-navigate', event => event.preventDefault())
  launcher.on('closed', () => {if (!quitting) app.quit()})
  let currentViewer: BrowserWindow | undefined
  function restore() {
    hidden=false
    const window=currentViewer ?? launcher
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
  handleClose(launcher)
  function createTray(data:string) {
    const icon=nativeImage.createFromDataURL(data)
    if (icon.isEmpty()) throw new Error('Empty tray icon')
    launcher.setIcon(icon)
    tray=new Tray(icon)
    tray.setToolTip('SofaTV')
    tray.on('click',restore)
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:'Открыть',click:restore},
      {label:'Настройки',click:()=>{
        restore()
        void media.settings(currentViewer ?? launcher,true)
      }},
      {type:'separator'},
      {label:'Выйти',click:()=>app.quit()}
    ]))
  }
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
      width: 1280, height: 820, show: false, backgroundColor: '#171620',
      webPreferences:{...webPreferences,preload:join(import.meta.dirname,'../windows/viewer/preload.cjs')}
    })
    const contents = viewer.webContents
    let previous:{bounds:Electron.Rectangle,maximized:boolean}|undefined
    function leaveMini() {
      if (!previous || viewer.isDestroyed()) return
      viewer.setAlwaysOnTop(false)
      viewer.setMenuBarVisibility(true)
      viewer.setBounds(previous.bounds)
      if (previous.maximized) viewer.maximize()
      previous=undefined
    }
    contents.on('did-start-navigation',details=>{
      if (details.isMainFrame && !details.isSameDocument) leaveMini()
    })
    contents.on('render-process-gone',leaveMini)
    contents.ipc.on('mini-view',(event,enabled)=>{
      if (viewer!==currentViewer || event.senderFrame!==contents.mainFrame ||
          URL.parse(contents.getURL())?.origin!==origin) return
      if (!enabled) return leaveMini()
      if (previous) return
      const area=screen.getDisplayMatching(viewer.getBounds()).workArea
      previous={bounds:viewer.getNormalBounds(),maximized:viewer.isMaximized()}
      if (previous.maximized) viewer.unmaximize()
      viewer.setMenuBarVisibility(false)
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
      submenu: [
        { label: 'Приложение', click: () => media.settings(viewer,true) },
        { label: 'Микрофон и камера', click: () => media.settings(viewer) }
      ]
    }, {
      label: available ? 'Обновление ' + available : 'Обновления',
      submenu: [{ label: 'Обновления SofaTV', click: openUpdates }]
    }]))
  }

  let busy = false
  ipcMain.handle('startup', (event,icon:string) => {
    if (event.sender === launcher.webContents) {
      try {
        if (!tray) createTray(icon)
      } catch {
        hidden=false
        tray?.destroy()
        tray=undefined
      }
      if (!hidden) launcher.show()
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
    handleClose(viewer)
    setMenu(viewer)
    viewer.on('closed', () => {
      currentViewer = undefined
      if (!launcher.isDestroyed() && !launcher.isVisible()) launcher.destroy()
    })
    launcher.hide()
    if (!hidden) viewer.show()
    if (result === 'unsaved') {
      void dialog.showMessageBox(viewer, { type: 'warning', message: 'Не удалось сохранить адрес сервера.' })
    }
    return result
  })
  await launcher.loadFile(join(import.meta.dirname, '../windows/launcher/index.html'))
}
