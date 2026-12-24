import { readFileSync, renameSync, writeFileSync } from 'node:fs'

export type Device = 'audio' | 'video'

function readPermissions(file: string): Record<string, unknown> {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {
    // Missing or damaged settings grant no access.
  }
  return {}
}

export function grants(file: string, origin: string): Device[] {
  const devices = readPermissions(file)[origin]
  return Array.isArray(devices) ? devices.filter(d => d === 'audio' || d === 'video') : []
}

export function saveGrants(file: string, origin: string, devices: Device[]) {
  const data = readPermissions(file)
  if (devices.length) data[origin] = devices
  else delete data[origin]
  writeFileSync(file + '.tmp', JSON.stringify(data))
  renameSync(file + '.tmp', file)
}

export function trusted(origin: string, url: string, main: boolean) {
  return main && URL.parse(url)?.origin === origin
}

export function streams<T>(sources: T[], index: number, requested: boolean, enabled: boolean) {
  const video = sources[index]
  if (!Number.isInteger(index) || !video) return null
  if (requested && enabled === true) return { video, audio: 'loopback' as const }
  return { video }
}
