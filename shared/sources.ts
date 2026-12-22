export const origin = 'https://rutube.ru'

export function rutubeId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value.trim())
    if (![origin,'https://www.rutube.ru'].includes(url.origin) || url.username || url.password) return null
    return url.pathname.match(/^\/(?:video|shorts|play\/embed)\/([a-f0-9]{32})\/?$/i)?.[1].toLowerCase() ?? null
  } catch { return null }
}
