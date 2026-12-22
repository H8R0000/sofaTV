import { useState } from 'react'

export function useUpload(setError: (message: string) => void) {
  const [progress, setProgress] = useState<number | null>(null)

  function upload(file: File | undefined, onComplete: (id?: string) => void) {
    if (!file || progress !== null) return
    const mkv=/\.mkv$/i.test(file.name)
    if ((!mkv && !/\.mp4$/i.test(file.name)) || !file.size || file.size > 16 * 1024 ** 3) {
      setError('Выберите непустой MP4 или MKV до 16 ГиБ.')
      return
    }
    setError('')
    setProgress(0)
    const req = new XMLHttpRequest()
    req.open('PUT', '/video')
    req.setRequestHeader('Content-Type', mkv ? 'video/x-matroska' : 'video/mp4')
    req.setRequestHeader('X-File-Name', encodeURIComponent(file.name))
    req.upload.onprogress = e => setProgress(Math.floor(e.loaded / file.size * 100))
    req.onloadend = () => {
      setProgress(null)
      onComplete(req.status === 201 && !mkv ? JSON.parse(req.responseText).id : undefined)
      if (req.status === 507) setError('Недостаточно места. На диске должно остаться 20 ГиБ.')
      else if (req.status === 409) setError('Другой файл ещё загружается. Попробуйте чуть позже.')
      else if (req.status !== 201) setError('Загрузка не удалась. Проверьте свободное место и повторите.')
    }
    req.send(file)
  }

  return {upload, progress}
}
