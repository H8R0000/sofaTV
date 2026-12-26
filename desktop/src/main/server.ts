import { readFileSync, renameSync, writeFileSync } from 'node:fs'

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
