import { ipcRenderer } from 'electron'
import type { UpdateState } from '../../main/updates.ts'

ipcRenderer.on('state', (_, current: string, state: UpdateState) => {
  const action = document.querySelector<HTMLButtonElement>('#action')!
  const hint = document.querySelector('p')!
  document.querySelector('#version')!.textContent = 'v' + current
  const titles = {
    idle: 'Обновления', checking: 'Проверяем обновления…', current: 'У вас последняя версия',
    available: 'Доступна версия ' + state.version, downloading: 'Загрузка · ' + state.percent + '%',
    cancelled: 'Загрузка отменена', installing: 'Открываем установщик…',
    error: 'Не удалось обновить sofaTV', dev: 'Запуск из исходников'
  }
  document.querySelector('h1')!.textContent = titles[state.phase]
  hint.textContent = ''
  if (state.phase === 'available') hint.textContent = 'После загрузки звонок завершится. Мастер заменит старую версию и сохранит настройки.'
  if (state.phase === 'cancelled') hint.textContent = 'Версия ' + current + ' осталась без изменений.'
  if (state.phase === 'dev') hint.textContent = 'Обновления доступны в установленном приложении.'
  if (state.phase === 'error') hint.textContent = 'Проверьте доступ к GitHub и повторите попытку.'
  if (state.phase === 'downloading') {
    const progress = document.createElement('progress')
    progress.max = 100
    progress.value = state.percent ?? 0
    const mb = (bytes: number) => (bytes / 1048576).toLocaleString('ru', { maximumFractionDigits: 1 })
    const size = state.total ? mb(state.transferred ?? 0) + ' из ' + mb(state.total) + ' МБ' : 'Подключение к GitHub…'
    hint.append(progress, state.percent === 100 ? 'Проверяем файл…' : size)
  }
  action.hidden = !['idle', 'available', 'current', 'error', 'cancelled'].includes(state.phase)
  action.textContent = state.phase === 'available' ? 'Обновить' : state.phase === 'error' ? 'Повторить' : 'Проверить'
  action.onclick = () => ipcRenderer.send(state.phase === 'available' ? 'install' : 'check')
  const close = document.querySelector<HTMLButtonElement>('#close')!
  close.textContent = state.phase === 'downloading' ? 'Отменить загрузку' : 'Закрыть'
  close.onclick = () => state.phase === 'downloading' ? ipcRenderer.send('cancel') : window.close()
  window.onkeydown = event => { if (event.key === 'Escape') window.close() }
})
