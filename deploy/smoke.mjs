import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { control } from './update.mjs'

const home=mkdtempSync(join(tmpdir(),'sofa-smoke-'))
const dir=join(home,'one')
const web=join(home,'two')
const current=join(home,'current')
const socket=join(home,'control.sock')
const archive=resolve('sofatv-server.tar.gz')
let child
try {
  const files=execFileSync('tar',['-tzf',archive],{encoding:'utf8'}).trim().split('\n')
  for (const file of files) {
    assert.match(file,/^\.\/(?:$|(?:server|shared)\/(?:[\w/.-]*\/|[\w/.-]+\.ts)?$|client\/(?:dist\/.*)?$|(?:package(?:-lock)?|release)\.json$)/)
    assert.doesNotMatch(file,/\.test\.|\.env|\.\.\//)
  }
  mkdirSync(dir)
  execFileSync('tar',['-xzf',archive],{cwd:dir})
  execFileSync('npm',['ci','--omit=dev','--ignore-scripts','--no-fund','--no-audit'],{cwd:dir,stdio:'inherit'})
  symlinkSync(dir,current)
  child=spawn(process.execPath,['server/index.ts'],{
    cwd:current,env:{PATH:process.env.PATH,SOFATV_HOME:home,SOFATV_MEDIA:join(home,'media')},stdio:'inherit'
  })
  for(let i=0;i<100 && !existsSync(socket) && child.exitCode===null;i++) await sleep(100)
  assert.ok(existsSync(socket))
  assert.ok(existsSync(join(home,'media')))
  const status=await control(home,'status')
  assert.equal(status.ready,true)
  const get=async()=>await (await fetch('http://127.0.0.1:3210/',{signal:AbortSignal.timeout(3000)})).text()
  assert.equal(await get(),readFileSync(join(dir,'client/dist/index.html'),'utf8'))
  mkdirSync(join(web,'client/dist'),{recursive:true})
  writeFileSync(join(web,'client/dist/index.html'),'new site')
  writeFileSync(join(web,'release.json'),JSON.stringify({tag:'next'}))
  symlinkSync(web,join(home,'switch'))
  renameSync(join(home,'switch'),current)
  assert.equal(await get(),'new site')
  assert.deepEqual(await control(home,'status'),{...status,web:'next'})
  assert.equal((await control(home,'prepare')).ready,true)
  assert.equal((await fetch('http://127.0.0.1:3210/')).status,503)
  console.log('Server archive and live Web switch OK')
} finally {
  if (child && child.exitCode===null) {
    const stopped=once(child,'exit')
    child.kill()
    await stopped
  }
  rmSync(home,{recursive:true,force:true})
}
