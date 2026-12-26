import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { watch } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import electron from 'electron'
import { createServer } from 'vite'

const desktop = resolve(import.meta.dirname, '..')
const vite = await createServer({ root: resolve(desktop, '../client'), server: { open: false } })
await vite.listen()
vite.printUrls()
delete process.env.ELECTRON_RUN_AS_NODE

function build() {
  return spawnSync(process.execPath, [process.env.npm_execpath, 'run', 'build'], {
    cwd: desktop, stdio: 'inherit'
  }).status === 0
}

if (!build()) process.exit(1)
const origin = vite.resolvedUrls.local[0]
for (let i = 0; ; i++) {
  const response = await fetch(origin + 'video/storage', { signal: AbortSignal.timeout(1000) }).catch(() => null)
  if (response?.ok && response.headers.get('content-type')?.includes('application/json')) break
  if (i === 30) throw Error('Сервер разработки не отвечает. Проверьте порт 3211.')
  await delay(300)
}

function launch() {
  const child = spawn(electron, ['.', '--local-dev'], {
    cwd: desktop, stdio: ['ignore', 'inherit', 'inherit', 'ipc']
  })
  child.once('exit', code => {
    if (child === current) process.exit(code ?? 1)
  })
  return child
}

let current = launch()
let timer
watch(resolve(desktop, 'src'), { recursive: true }, () => {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    if (!current || !build()) return
    const previous = current
    current = null
    previous.send('restart')
    await once(previous, 'exit')
    current = launch()
  }, 300)
})
