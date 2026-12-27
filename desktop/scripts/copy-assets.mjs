import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import ts from 'typescript'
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

copy('../client/src/app/palette.css','dist/assets/palette.css')
const scene = readFileSync('../client/src/app/lake.ts', 'utf8')
const compilerOptions = { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext }
writeFileSync('dist/assets/lake.js', ts.transpileModule(scene, {compilerOptions}).outputText)
copy('src/windows/launcher/scene.js', 'dist/windows/launcher/scene.js')
