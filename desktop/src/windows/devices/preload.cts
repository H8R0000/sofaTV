import { ipcRenderer } from 'electron'

ipcRenderer.once('devices', (_, origin: string, approved: string[], requested: string[]) => {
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
    hint.textContent = 'sofaTV запомнит разрешение для этого сервера.'
  } else {
    document.querySelector('section')!.hidden = false
    confirm.textContent = 'Сохранить'
    audio.checked = approved.includes('audio')
    video.checked = approved.includes('video')
    function update() {
      const revoked = [audio, video].some(input => approved.includes(input.id) && !input.checked)
      hint.textContent = revoked
        ? 'При сохранении страница перезагрузится и текущий звонок завершится.'
        : 'Если доступ выключен, sofaTV спросит снова.'
    }
    audio.onchange = video.onchange = update
    update()
  }
  confirm.onclick = () => ipcRenderer.send('confirm', audio.checked, video.checked)
  document.querySelector<HTMLButtonElement>('#close')!.onclick = () => window.close()
  document.querySelector<HTMLButtonElement>('#cancel')!.onclick = () => window.close()
  window.onkeydown = event => { if (event.key === 'Escape') window.close() }
})
