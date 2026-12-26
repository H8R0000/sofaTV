import assert from 'node:assert/strict'
import test from 'node:test'
import { createUpdates, latestTag } from './updates.ts'

const release = {
  tag_name: 'v0.10.0', draft: false, prerelease: false,
  assets: [{ name: 'sofaTV-Setup.exe' }, { name: 'latest.yml' }]
}

test('выбор стабильного релиза с обоими файлами Desktop', () => {
  const skipped = [
    { ...release, draft: true }, { ...release, prerelease: true },
    { ...release, tag_name: 'v1.0.0-beta.1' }, { ...release, tag_name: '../other' },
    { ...release, assets: release.assets.slice(1) }, { ...release, assets: release.assets.slice(0, 1) }
  ]
  assert.equal(latestTag(skipped), undefined)
  assert.equal(latestTag([...skipped, { ...release, tag_name: 'v0.9.0' }, release]), 'v0.10.0')
})

function fixture() {
  const calls: string[] = []
  const updater = {
    autoDownload: true, autoInstallOnAppQuit: true,
    setFeedURL(feed: { url: string }) { calls.push(feed.url) },
    async checkForUpdates() {
      return {
        isUpdateAvailable: true,
        cancellationToken: { cancelled: false, cancel() { this.cancelled = true; calls.push('cancel') } },
        updateInfo: {
          version: '0.10.0', files: [{ url: 'sofaTV-Setup.exe', sha512: Buffer.alloc(64).toString('base64') }]
        }
      }
    },
    async downloadUpdate() { calls.push('download') },
    quitAndInstall(silent: boolean, restart: boolean) { assert.ok(silent && restart); calls.push('install') }
  }
  const updates = createUpdates(updater, async () => [release], () => {})
  return { calls, updater, updates }
}

test('отмена не даёт позднему успеху запустить установку или повторную фоновую загрузку', async () => {
  const { calls, updates, updater } = fixture()
  let finish!: () => void
  const started = new Promise<void>(resolve => {
    updater.downloadUpdate = () => new Promise<void>(done => {
      calls.push('download')
      finish = done
      resolve()
    })
  })
  const pending = updates.check()
  await Promise.race([started, pending])
  assert.equal(updates.state.phase, 'downloading')
  updates.progress(25, 256, 1024)
  assert.equal(updates.state.transferred, 256)
  updates.cancel()
  updates.cancel()
  finish()
  await pending
  await updates.check(true)
  assert.equal(updates.state.phase, 'cancelled')
  assert.deepEqual(calls.slice(1), ['download', 'cancel'])
  updater.downloadUpdate = async () => {}
  await updates.check()
  assert.equal(updates.state.phase, 'ready')
})

test('скачивает в фоне один раз и ждёт подтверждения для тихой установки с перезапуском', async () => {
  const { calls, updater, updates } = fixture()
  await updates.install('0.10.0')
  await Promise.all([updates.check(true), updates.check(true)])
  assert.equal(updater.autoDownload, false)
  assert.equal(updater.autoInstallOnAppQuit, false)
  assert.equal(updates.state.phase, 'ready')
  assert.equal(updates.state.version, '0.10.0')
  updates.install('0.9.9')
  await updates.check(true)
  assert.deepEqual(calls, ['https://github.com/H8R0000/sofaTV/releases/download/v0.10.0/', 'download'])
  await Promise.all([updates.install('0.10.0'), updates.install('0.10.0'), updates.check()])
  assert.deepEqual(calls.slice(1), ['download', 'install'])
})

test('фоновая проверка не теряет готовую версию при сбое сети и замечает следующий выпуск', async () => {
  const { calls, updater } = fixture()
  let version = '0.10.0'
  const check = updater.checkForUpdates
  updater.checkForUpdates = async () => {
    const result = await check()
    result.updateInfo.version = version
    return result
  }
  const updates = createUpdates(updater, async () => {
    if (!version) throw Error('offline')
    return [{ ...release, tag_name: 'v' + version }]
  }, () => {})
  await updates.check(true)
  version = ''
  await updates.check(true)
  assert.deepEqual(updates.state, { phase: 'ready', version: '0.10.0' })
  version = '0.11.0'
  await updates.check(true)
  assert.deepEqual(updates.state, { phase: 'ready', version })
  updates.install('0.10.0')
  assert.ok(!calls.includes('install'))
})

test('после сбоя GitHub проверку можно повторить, отсутствие релиза не запускает загрузку', async () => {
  const { calls, updater } = fixture()
  let online = false
  const updates = createUpdates(updater, async () => {
    if (!online) throw Error('offline')
    return []
  }, () => {})
  await updates.check()
  assert.equal(updates.state.phase, 'error')
  online = true
  await updates.check()
  assert.equal(updates.state.phase, 'current')
  await updates.install('0.10.0')
  assert.deepEqual(calls, [])
})

test('подмена адреса установщика и сбой загрузки не запускают установку', async () => {
  const { calls, updater, updates } = fixture()
  const check = updater.checkForUpdates
  updater.checkForUpdates = async () => {
    const result = await check()
    result.updateInfo.files[0].url = 'https://other.invalid/setup.exe'
    return result
  }
  await updates.check()
  await updates.install('0.10.0')
  assert.equal(updates.state.phase, 'error')
  updater.checkForUpdates = check
  updater.downloadUpdate = async () => { throw Error('checksum') }
  await updates.check()
  await updates.install('0.10.0')
  assert.equal(updates.state.phase, 'error')
  assert.equal(calls.includes('install'), false)
})
