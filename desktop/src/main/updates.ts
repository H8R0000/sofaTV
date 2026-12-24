type Release = {
  tag_name: string
  draft: boolean
  prerelease: boolean
  assets: { name: string }[]
}

export type UpdateState = {
  phase: 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'cancelled' | 'installing' | 'error' | 'dev'
  version?: string
  percent?: number
  transferred?: number
  total?: number
}

type Cancellation = { readonly cancelled: boolean, cancel(): void }

type Updater<T extends Cancellation> = {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  setFeedURL(feed: { provider: 'generic', url: string }): void
  checkForUpdates(): Promise<{
    isUpdateAvailable: boolean
    cancellationToken?: T
    updateInfo: { version: string, files: { url: string, sha512: string }[] }
  } | null>
  downloadUpdate(token: NoInfer<T>): Promise<unknown>
  quitAndInstall(silent: boolean, restart: boolean): void
}

const repo = 'H8R0000/sofaTV'
const installer = 'sofaTV-Setup.exe'

export async function releases(): Promise<Release[]> {
  const response = await fetch('https://api.github.com/repos/' + repo + '/releases?per_page=100', {
    headers: { 'User-Agent': 'sofaTV-Desktop' }, signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw Error('GitHub ' + response.status)
  return response.json()
}

export function latestTag(releases: Release[]) {
  return releases.filter(r => !r.draft && !r.prerelease && /^v\d+\.\d+\.\d+$/.test(r.tag_name)
    && [installer, 'latest.yml'].every(name => r.assets.some(asset => asset.name === name)))
    .map(r => r.tag_name)
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0]
}

export function createUpdates<T extends Cancellation>(updater: Updater<T>, list: typeof releases, notify: (state: UpdateState) => void) {
  updater.autoDownload = false
  updater.autoInstallOnAppQuit = false
  let state: UpdateState = { phase: 'idle' }
  let token: T | undefined
  function set(next: UpdateState) {
    state = next
    notify(state)
  }
  function fail() { set({ phase: 'error' }) }

  async function check() {
    if (['checking', 'downloading', 'installing'].includes(state.phase)) return
    token = undefined
    set({ phase: 'checking' })
    try {
      const tag = latestTag(await list())
      if (!tag) return set({ phase: 'current' })
      updater.setFeedURL({ provider: 'generic', url: 'https://github.com/' + repo + '/releases/download/' + tag + '/' })
      const result = await updater.checkForUpdates()
      if (!result) return fail()
      if (!result.isUpdateAvailable) return set({ phase: 'current' })
      const { version, files } = result.updateInfo
      if ('v' + version !== tag || files.length !== 1 || files[0].url !== installer ||
          !/^[A-Za-z0-9+/]{86}==$/.test(files[0].sha512)) return fail()
      if (!result.cancellationToken) return fail()
      token = result.cancellationToken
      set({ phase: 'available', version })
    } catch { fail() }
  }

  async function install() {
    if (state.phase !== 'available' || !token) return
    const active = token
    set({ phase: 'downloading', version: state.version, percent: 0 })
    try {
      await updater.downloadUpdate(active)
      if (active.cancelled) return
      set({ phase: 'installing' })
      updater.quitAndInstall(false, true)
    } catch {
      if (!active.cancelled) fail()
    }
  }

  function cancel() {
    if (state.phase !== 'downloading' || !token) return
    token.cancel()
    set({ phase: 'cancelled', version: state.version })
  }

  return {
    get state() { return state },
    check, install, fail, cancel,
    progress(percent: number, transferred: number, total: number) {
      if (state.phase === 'downloading') set({ ...state, percent: Math.floor(percent), transferred, total })
    }
  }
}
