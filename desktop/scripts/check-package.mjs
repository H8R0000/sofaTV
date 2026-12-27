import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { extractFile, listPackage } from '@electron/asar'

const personal = process.env.SOFATV_PERSONAL === '1'
const output = personal ? 'release' : 'release/public'
const resources = join(output, 'win-unpacked/resources')
assert.ok(existsSync(join(output, 'sofaTV-Setup.exe')), 'Нет установщика sofaTV-Setup.exe')
const archive = join(resources, 'app.asar')
const files = listPackage(archive).map(path => path.replaceAll('\\', '/').slice(1))
const manifest = JSON.parse(extractFile(archive, 'package.json').toString())
assert.equal(manifest.main, 'dist/main/index.js')
assert.ok(files.includes(manifest.main))
assert.ok(files.includes('dist/assets/lake.js'))
assert.ok(files.includes('dist/assets/palette.css'))
assert.ok(files.includes('dist/windows/launcher/scene.js'))
for (const name of ['media.js', 'server.js', 'permissions.js', 'preferences.js', 'updates.js', 'update-window.js']) {
  assert.ok(files.includes('dist/main/' + name), name)
}
assert.ok(files.includes('node_modules/electron-updater/out/main.js'))
assert.ok(existsSync(join(resources, 'app-update.yml')))
for (const window of ['launcher', 'devices', 'picker', 'updates']) {
  for (const name of ['index.html', 'preload.cjs']) {
    const path = 'dist/windows/' + window + '/' + name
    assert.ok(files.includes(path), path)
  }
}
assert.equal(manifest.productName,'SofaTV')
assert.ok(existsSync(join(output,'win-unpacked/SofaTV.exe')))
for (const name of ['owl16.svg', 'owl44.svg', 'fonts/plex400.ttf', 'fonts/plex600.ttf', 'fonts/plex-OFL.txt']) {
  assert.ok(files.includes('dist/assets/' + name), name)
}
assert.ok(!files.some(name => /\.test\.|permissions\.json|server\.txt|^server\//.test(name)))
const preset = join(resources, 'desktop-server.txt')
if (personal) {
  assert.deepEqual(readFileSync(preset), readFileSync('../.local-bin/desktop-server.txt'))
} else {
  assert.ok(!existsSync(preset))
  const metadata = readFileSync(join(output, 'latest.yml'), 'utf8')
  assert.ok(metadata.includes('version: ' + manifest.version))
  assert.ok(metadata.includes('url: sofaTV-Setup.exe'))
  const hash = createHash('sha512').update(readFileSync(join(output, 'sofaTV-Setup.exe'))).digest('base64')
  assert.ok(metadata.includes('sha512: ' + hash))
}
console.log('Состав установочного пакета проверен')
