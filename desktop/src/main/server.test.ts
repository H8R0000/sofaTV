import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { address, autoConnect, connect, savedAddress, startup, developmentOrigin } from './server.ts'

test('автовход ждёт сеть и прекращает попытки сразу после успеха', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const starts: number[] = []
  const progress: number[][] = []
  const result = autoConnect(new AbortController().signal, async () => {
    starts.push(Date.now())
    return starts.length === 3 ? 'connected' : 'failed'
  }, (attempt, delay) => progress.push([attempt, delay]))
  for (const count of [1, 2]) {
    await new Promise(resolve => setImmediate(resolve))
    t.mock.timers.tick(4999)
    assert.equal(starts.length, count)
    t.mock.timers.tick(1)
  }
  assert.equal(await result, 'connected')
  assert.deepEqual(starts, [0, 5000, 10000])
  assert.deepEqual(progress, [[2, 5000], [2, 0], [3, 5000], [3, 0]])
})

test('минутный лимит автовхода включает паузы и медленные загрузки', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const limits: number[] = []
  const result = autoConnect(new AbortController().signal, async timeout => {
    limits.push(timeout)
    t.mock.timers.tick(timeout)
    return 'failed'
  }, () => {})
  for (let i = 0; i < 2; i++) {
    await new Promise(resolve => setImmediate(resolve))
    t.mock.timers.tick(5000)
  }
  assert.equal(await result, 'failed')
  assert.deepEqual(limits, [20000, 20000, 10000])
  assert.equal(Date.now(), 60000)
})

test('отмена во время паузы не открывает старый сервер', async () => {
  const controller = new AbortController()
  let attempts = 0
  const result = autoConnect(controller.signal, async () => {
    attempts++
    return 'failed'
  }, () => {})
  await new Promise(resolve => setImmediate(resolve))
  controller.abort()
  assert.equal(await result, 'cancelled')
  assert.equal(attempts, 1)
})

test('локальный Vite открывается только при явном запуске из исходников', () => {
  const flag = ['--local-dev']
  assert.equal(developmentOrigin(false, flag), 'http://127.0.0.1:5173')
  assert.equal(developmentOrigin(true, flag), null)
  assert.equal(developmentOrigin(false, []), null)
  assert.equal(developmentOrigin(false, ['--local-dev=http://other.example']), null)
  assert.equal(address('http://127.0.0.1:5173'), null)
})

test('локальный адрес только заполняет поле, сохранённый открывается автоматически', t => {
  const dir = mkdtempSync(join(tmpdir(), 'sofatv-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'server.txt')
  const preset = join(dir, 'default.txt')
  writeFileSync(preset, 'https://first.example/')
  assert.deepEqual(startup(file, preset), { value: 'https://first.example', auto: false })
  writeFileSync(file, 'https://other.example')
  assert.deepEqual(startup(file, preset), { value: 'https://other.example', auto: true })
})

test('принимается только корневой HTTPS-адрес без учётных данных', () => {
  assert.equal(address(' HTTPS://Example.org:8443/ '), 'https://example.org:8443')
  for (const value of ['', 'http://example.org', 'file:///a', 'https:host', 'https://a:b@host',
    'https://host/path', 'https://host/?secret', 'https://host/#room', 'https://host:99999']) {
    assert.equal(address(value), null, value)
  }
})

test('после перезапуска остаётся только последний успешно открытый сервер', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'sofatv-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'server.txt')
  assert.equal(savedAddress(file), null)
  writeFileSync(file, 'javascript:alert(0)')
  assert.equal(savedAddress(file), null)
  const ok = async (url: string) => ({ url, status: 200, title: 'SofaTV · Кинозал' })
  assert.equal(await connect(file, 'http://a', async () => assert.fail()), 'invalid')
  assert.equal(await connect(file, 'https://A/', ok), 'connected')
  for (const load of [
    async () => { throw Error('offline') },
    async () => ({ ...await ok('https://b'), status: 503 }),
    async () => ({ ...await ok('https://b'), title: 'Login' }),
    async () => ok('https://other')
  ]) {
    assert.equal(await connect(file, 'https://b', load), 'failed')
    assert.equal(savedAddress(file), 'https://a')
  }
  assert.equal(await connect(file, 'https://b', ok), 'connected')
  assert.equal(savedAddress(file), 'https://b')
  assert.equal(await connect(join(dir, 'missing', 'server.txt'), 'https://b', ok), 'unsaved')
})
