import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const read=file=>JSON.parse(readFileSync(file,'utf8'))
const version=process.argv[2]
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) throw Error('Ожидается X.Y.Z')
const dir=mkdtempSync(join(tmpdir(),'sofatv-package-'))
try {
  const pkg=read('package.json')
  const lock=read('package-lock.json')
  const hash=createHash('sha256')
  hash.update(JSON.stringify(pkg.dependencies))
  for (const [name,info] of Object.entries(lock.packages)) {
    if (name && !info.dev) hash.update(JSON.stringify([name,info]))
  }
  for (const folder of ['server','shared']) {
    for (const file of readdirSync(folder,{recursive:true}).sort()) {
      if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue
      const path=join(folder,file)
      cpSync(path,join(dir,path))
      hash.update(path.replaceAll('\\','/')).update('\0').update(readFileSync(path))
    }
  }
  cpSync('client/dist',join(dir,'client/dist'),{recursive:true})
  const html=readFileSync(join(dir,'client/dist/index.html'),'utf8')
  if (!html.includes('/assets/')) throw Error('Сначала соберите сайт')
  pkg.version=lock.version=lock.packages[''].version=version
  const save=(file,value)=>writeFileSync(join(dir,file),JSON.stringify(value,null,2)+'\n')
  save('package.json',pkg)
  save('package-lock.json',lock)
  save('release.json',{tag:'v'+version,backend:hash.digest('hex'),assets:readdirSync(join(dir,'client/dist/assets'))})
  execFileSync('tar',['-czf',resolve('sofatv-server.tar.gz'),'-C',dir,'.'])
} finally {rmSync(dir,{recursive:true,force:true})}
