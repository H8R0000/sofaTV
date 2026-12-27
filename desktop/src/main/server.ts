import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import timers from 'node:timers/promises'

export function developmentOrigin(packaged: boolean, args: string[]) {
  return !packaged && args.includes('--local-dev') ? 'http://127.0.0.1:5173' : null
}

export function address(value: string): string | null {
  const raw = value.trim()
  if (!/^https:\/\/[^/?#@\\\s]+\/?$/i.test(raw)) return null
  return URL.parse(raw)?.origin ?? null
}

export function savedAddress(file: string) {
  try {
    return address(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

export function startup(file: string, preset: string) {
  const saved = savedAddress(file)
  return { value: saved ?? savedAddress(preset) ?? '', auto: saved !== null }
}

type Page = { url: string, status: number, title: string }

export const loadTimeout = 20_000

export async function autoConnect(
  signal: AbortSignal,
  attempt: (timeout: number) => ReturnType<typeof connect>,
  progress: (attempt: number, delay: number) => void
) {
  const deadline = Date.now() + 60_000
  const pause = 5000
  for (let number = 1; !signal.aborted; number++) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) return 'failed'
    if (number > 1) progress(number, 0)
    const result = await attempt(Math.min(loadTimeout, remaining))
    if (result !== 'failed') return result
    if (signal.aborted) break
    if (deadline - Date.now() <= pause) return 'failed'
    progress(number + 1, pause)
    try {
      await timers.setTimeout(pause, undefined, { signal })
    } catch (error) {
      if (!signal.aborted) throw error
    }
  }
  return 'cancelled'
}

export async function connect(file: string, value: string, load: (url: string) => Promise<Page>) {
  const origin = address(value)
  if (!origin) return 'invalid'
  try {
    const page = await load(origin)
    if (page.status !== 200 || new URL(page.url).origin !== origin ||
        !/^SofaTV\b/i.test(page.title)) return 'failed'
  } catch {
    return 'failed'
  }
  try {
    writeFileSync(file + '.tmp', origin)
    renameSync(file + '.tmp', file)
    return 'connected'
  } catch {
    return 'unsaved'
  }
}
