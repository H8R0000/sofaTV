import { ipcRenderer } from 'electron'

window.addEventListener('DOMContentLoaded', async () => {
  new ResizeObserver(() => {
    ipcRenderer.send('content-height', Math.ceil(document.documentElement.getBoundingClientRect().height))
  }).observe(document.body)
  const form = document.querySelector('form')!
  const input = document.querySelector('input')!
  const submit = form.querySelector('button')!
  const updates = document.querySelector<HTMLButtonElement>('#updates')!
  updates.onclick = () => ipcRenderer.send('updates')
  ipcRenderer.on('version', (_, version?: string) => {
    updates.textContent = version ? 'Обновление ' + version : 'Обновления'
  })
  const change = document.querySelector<HTMLButtonElement>('#change')!
  const message = document.querySelector('p')!

  function edit() {
    message.textContent = ''
    input.readOnly = false
    submit.textContent = 'Подключиться'
    change.hidden = true
    input.select()
  }

  async function openServer() {
    submit.disabled = input.readOnly = change.hidden = true
    document.body.classList.add('connecting')
    const result = await ipcRenderer.invoke('connect', input.value)
    document.body.classList.remove('connecting')
    submit.disabled = false
    if (result === 'invalid') {
      edit()
      message.textContent = 'Введите HTTPS-адрес без логина, пути и параметров.'
    } else if (result === 'failed') {
      message.textContent = 'Не удалось открыть SofaTV. Проверьте адрес и доступ к серверу.'
      submit.textContent = 'Повторить'
      change.hidden = false
    }
  }

  form.onsubmit = event => {
    event.preventDefault()
    void openServer()
  }
  change.onclick = edit
  const icon=document.createElement('canvas')
  icon.width=icon.height=32
  const owl=new Image()
  owl.src='../../assets/owl16.svg'
  let png=''
  try {
    await owl.decode()
    icon.getContext('2d')!.drawImage(owl,0,0,32,32)
    png=icon.toDataURL()
  } catch { /* The main process keeps the window visible without a tray. */ }
  const { value, auto } = await ipcRenderer.invoke('startup',png)
  input.value = value
  if (auto) await openServer()
  else document.body.classList.remove('connecting')
})
