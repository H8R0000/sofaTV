import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync, readdirSync } from 'node:fs'
import { connect } from 'node:net'
import { basename, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const repo='H8R0000/sofaTV'
const archive='sofatv-server.tar.gz'
const stable=/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const compare=(a,b)=>a.localeCompare(b,'en',{numeric:true})
const json=file=>JSON.parse(readFileSync(file,'utf8'))

export function latest(list,current) {
  return list.filter(r=>r.draft===false && r.prerelease===false && stable.test(r.tag_name)
    && compare(r.tag_name,current)>0 && r.assets.some(a=>a.name===archive))
    .sort((a,b)=>compare(b.tag_name,a.tag_name))
    .map(r=>({tag:r.tag_name,digest:r.assets.find(a=>a.name===archive).digest}))[0]
}

export function verify(data,digest) {
  if ('sha256:'+createHash('sha256').update(data).digest('hex')!==digest)
    throw Error('Неверная контрольная сумма пакета')
}

export async function activate(old,next,backend,ops) {
  if (backend && !await ops.prepare()) return false
  ops.point(next)
  try {
    if (backend) ops.restart()
    if (!await ops.healthy(next)) throw Error('Не удалось запустить '+next)
    return true
  } catch (error) {
    ops.point(old)
    if (backend) ops.restart()
    if (!await ops.healthy(old)) throw Error('Проверьте службу после отката на '+old,{cause:error})
    ops.reject(next)
    throw error
  }
}

async function get(url) {
  const res=await fetch(url,{headers:{'User-Agent':'SofaTV-Server'},signal:AbortSignal.timeout(60000)})
  if (!res.ok) throw Error('GitHub '+res.status)
  return res
}

export function control(home,command) {
  return new Promise((resolve,reject)=>{
    const socket=connect(join(home,'control.sock'),()=>socket.write(command+'\n'))
    let data=''
    socket.setTimeout(3000,()=>socket.destroy(Error('Нет ответа службы')))
    socket.on('error',reject)
    socket.on('data',part=>{data+=part})
    socket.on('end',()=>{
      try {resolve(JSON.parse(data))} catch (error) {reject(error)}
    })
  })
}

async function stage(home,{tag,digest}) {
  const release=join(home,'releases',tag)
  if (existsSync(release)) {
    if (readFileSync(join(release,'.digest'),'utf8')!==digest) throw Error('Пакет версии изменился')
    return release
  }
  const temp=join(home,'staging')
  const response=await get('https://github.com/'+repo+'/releases/download/'+tag+'/'+archive)
  const data=Buffer.from(await response.arrayBuffer())
  verify(data,digest)
  rmSync(temp,{recursive:true,force:true})
  mkdirSync(temp,{mode:0o700})
  execFileSync('tar',['-xzf','-','--no-same-owner','--no-same-permissions'],{cwd:temp,input:data})
  const meta=json(join(temp,'release.json'))
  if (meta.tag!==tag || !/^[a-f0-9]{64}$/.test(meta.backend) || !existsSync(join(temp,'client/dist/index.html')))
    throw Error('Неверный пакет сервера')
  execFileSync('npm',['ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund'],{cwd:temp,stdio:'inherit'})
  writeFileSync(join(temp,'.digest'),digest)
  renameSync(temp,release)
  return release
}

const system=(...args)=>execFileSync('systemctl',['--user',...args,'sofatv.service'],{encoding:'utf8'}).trim()

// The first installation still runs the original checkout without a control socket.
function legacyIdle(media) {
  const pid=system('show','-p','MainPID','--value')
  if (!Number(pid) || existsSync(join(media,'.sofatv-download.json'))) return false
  const connections=execFileSync('ss',['-Htnp','state','established'],{encoding:'utf8'})
  if (connections.includes('pid='+pid+',')) return false
  return !readFileSync('/proc/'+pid+'/task/'+pid+'/children','utf8').trim()
}

async function main(home) {
  if (!home || home==='/' || !existsSync(join(home,'current'))) throw Error('Проверьте SOFATV_HOME')
  const current=join(home,'current')
  const old=realpathSync(current)
  const managed=existsSync(join(old,'release.json'))
  const prev=managed ? json(join(old,'release.json')) : {tag:'v'+json(join(old,'package.json')).version}
  if (!stable.test(prev.tag)) throw Error('Неизвестная версия')
  const next=latest(await (await get('https://api.github.com/repos/'+repo+'/releases?per_page=100')).json(),prev.tag)
  if (!next) return
  const rejected=join(home,'rejected')
  if (existsSync(rejected) && readFileSync(rejected,'utf8')===next.tag) return
  const target=await stage(home,next)
  const meta=json(join(target,'release.json'))
  const backend=meta.backend!==prev.backend
  // Keep the previous Vite chunks for open tabs that load HLS on demand.
  for (const file of prev.assets ?? []) {
    if (basename(file)!==file || meta.assets.includes(file)) continue
    const dst=join(target,'client/dist/assets',file)
    if (!existsSync(dst)) linkSync(join(old,'client/dist/assets',file),dst)
  }
  const success=await activate(old,target,backend,{
    prepare:async()=>managed ? (await control(home,'prepare')).ready : legacyIdle(process.env.SOFATV_MEDIA),
    point(dir) {
      const link=join(home,'switch')
      rmSync(link,{force:true})
      symlinkSync(dir,link)
      renameSync(link,current)
    },
    restart:()=>system('restart'),
    async healthy(dir) {
      for (let i=0;i<30;i++) {
        await sleep(500)
        try {
          if (!managed && dir===old) {
            if (i>=3 && system('is-active')==='active') return true
          } else {
            const status=await control(home,'status')
            const expected=json(join(dir,'release.json'))
            if (status.backend===expected.backend && status.web===expected.tag && status.ready) return true
          }
        } catch { /* Wait for the new process to listen. */ }
      }
      return false
    },
    reject:()=>writeFileSync(rejected,next.tag)
  })
  console.log(next.tag,success ? 'Установлено' : 'Отложено до завершения работы')
  if (!success) return
  const live=(await control(home,'status')).server
  for (const tag of readdirSync(join(home,'releases'))) {
    if (stable.test(tag) && compare(tag,next.tag)<0 && tag!==basename(old) && tag!==live)
      rmSync(join(home,'releases',tag),{recursive:true})
  }
}

if (import.meta.main) {
  const home=process.env.SOFATV_HOME
  if (process.argv[2]==='status') console.log(await control(home,'status'))
  else await main(home)
}
