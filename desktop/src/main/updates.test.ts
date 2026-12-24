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
    quitAndInstall(silent: boolean) { assert.equal(silent, false); calls.push('install') }
  }
  const updates = createUpdates(updater, async () => [release], () => {})
  return { calls, updater, updates }
}

test('отмена прерывает загрузку, поздний успех не запускает установку, повтор работает', async () => {
  const { calls, updates } = fixture()
  await updates.check()
  const pending = updates.install()
  updates.progress(25, 256, 1024)
  assert.equal(updates.state.transferred, 256)
  updates.cancel()
  updates.cancel()
  await pending
  assert.equal(updates.state.phase, 'cancelled')
  assert.equal(calls.filter(call => call === 'cancel').length, 1)
  assert.ok(!calls.includes('install'))
  await updates.check()
  await updates.install()
  assert.equal(calls.at(-1), 'install')
})

test('проверка ничего не устанавливает, двойной клик запускает одно обновление', async () => {
  const { calls, updater, updates } = fixture()
  await updates.install()
  await updates.check()
  assert.equal(updater.autoDownload, false)
  assert.equal(updater.autoInstallOnAppQuit, false)
  assert.deepEqual(calls, ['https://github.com/H8R0000/sofaTV/releases/download/v0.10.0/'])
  assert.equal(updates.state.phase, 'available')
  await Promise.all([updates.install(), updates.install(), updates.check()])
  assert.deepEqual(calls.slice(1), ['download', 'install'])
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
  await updates.install()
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
  await updates.install()
  assert.equal(updates.state.phase, 'error')
  updater.checkForUpdates = check
  await updates.check()
  updater.downloadUpdate = async () => { throw Error('checksum') }
  await updates.install()
  assert.equal(updates.state.phase, 'error')
  assert.equal(calls.includes('install'), false)
})
