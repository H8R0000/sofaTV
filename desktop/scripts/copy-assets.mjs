import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

function copy(source, target) {
  mkdirSync(dirname(target), { recursive: true })
  copyFileSync(source, target)
}

for (const window of readdirSync('src/windows', { withFileTypes: true })) {
  if (!window.isDirectory() || window.name==='viewer') continue
  const page = join('windows', window.name, 'index.html')
  copy(join('src', page), join('dist', page))
}

for (const asset of ['owl16.svg', 'owl44.svg', 'fonts/plex400.ttf', 'fonts/plex600.ttf', 'fonts/plex-OFL.txt']) {
  copy(join('../client/public', asset), join('dist/assets', asset))
}
