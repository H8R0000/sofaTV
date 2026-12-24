import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { trusted, streams, grants, saveGrants } from './media.ts'

test('разрешения переживают перезапуск, разделены по серверу и устройству и отзываются', t => {
  const dir = mkdtempSync(join(tmpdir(), 'sofatv-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'permissions.json')
  const a = 'https://a.example'
  const b = a + ':8443'
  assert.deepEqual(grants(file, a), [])
  saveGrants(file, a, ['audio'])
  assert.deepEqual(grants(file, a), ['audio'])
  assert.deepEqual(grants(file, b), [])
  saveGrants(file, b, ['video'])
  saveGrants(file, a, ['audio', 'video'])
  assert.deepEqual(grants(file, a), ['audio', 'video'])
  saveGrants(file, a, ['audio'])
  assert.deepEqual(grants(file, a), ['audio'])
  assert.deepEqual(grants(file, b), ['video'])
  writeFileSync(file, '{')
  assert.deepEqual(grants(file, a), [])
})

test('доступ только для главной страницы выбранного сервера', () => {
  const origin = 'https://a.example'
  assert.equal(trusted(origin, origin + '/#/room/main', true), true)
  assert.equal(trusted(origin, origin, false), false)
  for (const url of [origin + '.evil', origin + ':8443', 'http://a.example', 'file:///a', '']) {
    assert.equal(trusted(origin, url, true), false)
  }
})

test('показ требует выбора, системный звук требует запроса и согласия', () => {
  const sources = [{ id: 'screen:0:0' }, { id: 'window:1:0' }]
  assert.deepEqual(streams(sources, -1, true, true), null)
  assert.deepEqual(streams(sources, 2, true, true), null)
  assert.deepEqual(streams(sources, 0, true, false), { video: sources[0] })
  assert.deepEqual(streams(sources, 1, false, true), { video: sources[1] })
  assert.deepEqual(streams(sources, 1, true, true), { video: sources[1], audio: 'loopback' })
})
