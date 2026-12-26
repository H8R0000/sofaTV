type Release = {
  tag_name: string
  draft: boolean
  prerelease: boolean
  assets: { name: string }[]
}

export type UpdateState = {
  phase: 'idle' | 'checking' | 'current' | 'ready' | 'downloading' | 'cancelled' | 'installing' | 'error' | 'dev'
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
    headers: { 'User-Agent': 'SofaTV-Desktop' }, signal: AbortSignal.timeout(15000)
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

  let checking = false
  async function check(background = false) {
    if (checking || ['downloading', 'installing'].includes(state.phase)) return
    checking = true
    const previous = state
    const keep = previous.phase === 'ready' || (background && previous.phase === 'cancelled')
    token = undefined
    if (!keep) set({ phase: 'checking' })
    try {
      const tag = latestTag(await list())
      if (keep && (state !== previous || !tag ||
          tag.localeCompare('v' + previous.version, 'en', { numeric: true }) <= 0)) return
      if (keep) set({ phase: 'checking' })
      if (!tag) return set({ phase: 'current' })
      updater.setFeedURL({ provider: 'generic', url: 'https://github.com/' + repo + '/releases/download/' + tag + '/' })
      const result = await updater.checkForUpdates()
      if (!result) return fail()
      if (!result.isUpdateAvailable) return set({ phase: 'current' })
      const { version, files } = result.updateInfo
      if ('v' + version !== tag || files.length !== 1 || files[0].url !== installer ||
          !/^[A-Za-z0-9+/]{86}==$/.test(files[0].sha512)) return fail()
      if (!result.cancellationToken) return fail()
      const active = token = result.cancellationToken
      set({ phase: 'downloading', version, percent: 0 })
      await updater.downloadUpdate(active)
      if (!active.cancelled) set({ phase: 'ready', version })
    } catch {
      if (!token?.cancelled && state !== previous && state.phase !== 'installing') fail()
    } finally {
      checking = false
    }
  }

  function install(version: string | undefined) {
    if (state.phase !== 'ready' || version !== state.version) return
    set({ phase: 'installing' })
    try {
      updater.quitAndInstall(true, true)
    } catch { fail() }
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
