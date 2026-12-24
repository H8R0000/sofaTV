import { ipcRenderer } from 'electron'

window.addEventListener('DOMContentLoaded', async () => {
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
    message.textContent = 'Подключение…'
    const result = await ipcRenderer.invoke('connect', input.value)
    submit.disabled = false
    if (result === 'invalid') {
      edit()
      message.textContent = 'Введите HTTPS-адрес без логина, пути и параметров.'
    } else if (result === 'failed') {
      message.textContent = 'Не удалось открыть sofaTV. Проверьте адрес и доступ к серверу.'
      submit.textContent = 'Повторить'
      change.hidden = false
    }
  }

  form.onsubmit = event => {
    event.preventDefault()
    void openServer()
  }
  change.onclick = edit
  ipcRenderer.on('change', edit)
  const { value, auto } = await ipcRenderer.invoke('startup')
  input.value = value
  if (auto) await openServer()
})
