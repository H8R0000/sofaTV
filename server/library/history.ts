import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Progress } from '../../shared/playback.ts'

export function openHistory(folder: string) {
  const file = join(folder, '.sofatv-history.json')
  const entries = new Map<string, Progress>()
  try {
    if (existsSync(file)) {
      for (const [name, value] of JSON.parse(readFileSync(file, 'utf8'))) {
        if (typeof name === 'string' && Number.isFinite(value?.position) && value.position >= 0
          && Number.isFinite(value.watchedAt)) entries.set(name, value)
      }
    }
  } catch {
    console.warn('Не удалось прочитать историю просмотров')
  }
  return {
    keys: () => entries.keys(),
    get: (name: string) => entries.get(name),
    save(name: string, progress?: Progress) {
      if (progress) entries.set(name, progress)
      else if (!entries.delete(name)) return
      const temp = file + '.' + process.pid + '.tmp'
      try {
        writeFileSync(temp, JSON.stringify([...entries]))
        renameSync(temp, file)
      } catch {
        console.warn('Не удалось сохранить историю просмотров на диске')
      }
    }
  }
}
