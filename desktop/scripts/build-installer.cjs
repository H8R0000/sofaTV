const { join } = require('node:path')
const { execFileSync } = require('node:child_process')
const { mkdirSync, copyFileSync } = require('node:fs')

const framework = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319')
const output = join('dist', 'installer')
const source = join('src', 'installer')
mkdirSync(output, { recursive: true })
for (const font of ['plex400.ttf', 'plex600.ttf', 'plex-OFL.txt']) {
  copyFileSync(join('dist', 'assets', 'fonts', font), join(output, font))
}
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
execFileSync(require('electron'), [join('scripts', 'render-lake.cjs')], { env, stdio: 'inherit' })

const args = [
  '/nologo', '/codepage:65001', '/platform:x64', '/optimize+', '/r:System.Xaml.dll',
  ...['WindowsBase', 'PresentationCore', 'PresentationFramework'].map(name => '/r:' + join(framework, 'WPF', name + '.dll')),
  '/resource:' + join(source, 'Wizard.xaml') + ',Wizard.xaml',
  '/resource:' + join(output, 'lake.png') + ',lake.png',
  '/resource:' + join(output, 'owl.png') + ',owl.png'
]
const compiler = join(framework, 'csc.exe')
const test = join(output, 'Wizard.test.exe')
execFileSync(compiler, [...args, '/main:WizardTests', '/out:' + test, join(source, 'Wizard.cs'), join(source, 'Wizard.test.cs')], { stdio: 'inherit' })
execFileSync(test, [], { stdio: 'inherit' })
execFileSync(compiler, [...args, '/target:winexe', '/out:' + join(output, 'Wizard.exe'), join(source, 'Wizard.cs')], { stdio: 'inherit' })
