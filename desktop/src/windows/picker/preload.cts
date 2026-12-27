import { ipcRenderer } from 'electron'

type Source = { name: string, image: string, screen: boolean }

ipcRenderer.once('sources', (_, sources: Source[], audio: boolean, theme:string) => {
  document.documentElement.dataset.theme=theme
  const list = document.querySelector('main')!
  const sound = document.querySelector('input')!
  const share = document.querySelector<HTMLButtonElement>('#share')!
  document.querySelector('label')!.hidden = !audio
  let selected = -1
  let display = 0
  sources.forEach((source, index) => {
    const button = document.createElement('button')
    const image = document.createElement('img')
    image.alt = ''
    image.src = source.image
    button.title = source.screen ? 'Экран ' + ++display : source.name
    button.append(image, button.title)
    button.onclick = () => {
      list.children[selected]?.removeAttribute('aria-pressed')
      selected = index
      button.setAttribute('aria-pressed', 'true')
      share.disabled = false
    }
    list.append(button)
  })
  share.onclick = () => ipcRenderer.send('select', selected, sound.checked)
  document.querySelector<HTMLButtonElement>('#cancel')!.onclick = () => window.close()
  window.onkeydown = event => { if (event.key === 'Escape') window.close() }
})
