import { ipcRenderer } from 'electron'

ipcRenderer.once('devices', (_, origin: string, approved: string[], requested: string[], settings:{login:boolean,tray:boolean}, application:boolean, canChangeServer:boolean, version:string|undefined,theme:string) => {
  document.documentElement.dataset.theme=theme
  const login=document.querySelector<HTMLInputElement>('#login')!
  const tray=document.querySelector<HTMLInputElement>('#tray')!
  const audio = document.querySelector<HTMLInputElement>('#audio')!
  const video = document.querySelector<HTMLInputElement>('#video')!
  const confirm = document.querySelector<HTMLButtonElement>('#confirm')!
  const hint = document.querySelector('p')!
  document.querySelector('#server')!.textContent = origin

  if (requested.length) {
    const heading = document.querySelector('h1')!
    const names = requested.map(device => device === 'audio' ? 'микрофону' : 'камере')
    heading.textContent = 'Доступ к ' + names.join(' и ')
    const icon = document.querySelector('#' + requested[0])!.parentElement!.querySelector('svg')!
    heading.prepend(icon)
    hint.textContent = 'SofaTV запомнит разрешение для этого сервера.'
  } else {
    document.title='SofaTV · Настройки'
    document.querySelector('h1')!.style.display='none'
    document.querySelector('nav')!.hidden=false
    const appTab=document.querySelector<HTMLButtonElement>('#appTab')!
    const devicesTab=document.querySelector<HTMLButtonElement>('#devicesTab')!
    devicesTab.hidden=!origin
    const change=document.querySelector<HTMLButtonElement>('#changeServer')!
    change.hidden=!origin || !canChangeServer
    change.onclick=()=>ipcRenderer.send('change-server')
    const updates=document.querySelector<HTMLButtonElement>('#updates')!
    if (version) updates.querySelector('span')!.textContent='Обновить до '+version
    updates.onclick=()=>ipcRenderer.send('updates')
    login.checked=settings.login
    tray.checked=settings.tray
    appTab.onclick=()=>{application=true;update()}
    devicesTab.onclick=()=>{application=false;update()}
    confirm.textContent = 'Сохранить'
    audio.checked = approved.includes('audio')
    video.checked = approved.includes('video')
    function update() {
      appTab.setAttribute('aria-pressed',String(application))
      devicesTab.setAttribute('aria-pressed',String(!application))
      document.getElementById('application')!.hidden=!application
      document.getElementById('devices')!.hidden=application
      document.getElementById('server')!.hidden=application
      const revoked = [audio, video].some(input => approved.includes(input.id) && !input.checked)
      hint.textContent = revoked ? 'Страница перезагрузится, звонок завершится.' : ''
    }
    audio.onchange = video.onchange = update
    update()
  }
  confirm.onclick = () => ipcRenderer.send('confirm', audio.checked, video.checked,login.checked,tray.checked)
  document.querySelector<HTMLButtonElement>('#close')!.onclick = () => window.close()
  document.querySelector<HTMLButtonElement>('#cancel')!.onclick = () => window.close()
  window.onkeydown = event => { if (event.key === 'Escape') window.close() }
})
