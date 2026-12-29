import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

const stable=/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
export function plan(version,notes,tags,files) {
  const tag='v'+version
  if (!stable.test(tag) || !notes?.trim()) throw Error('Укажите версию X.Y.Z и описание')
  if (tags.some(t=>stable.test(t) && t.localeCompare(tag,'en',{numeric:true})>=0))
    throw Error('Нужна новая версия')
  return files.some(file=>/^(desktop\/|client\/src\/app\/(lake\.ts|palette\.css)$|client\/public\/(fonts\/|(owl16|owl44|snow-owl)\.svg$))/.test(file))
}

if (import.meta.main) {
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim().split('\n')
  const releases=JSON.parse(execFileSync('gh',['api','repos/{owner}/{repo}/releases?per_page=100'],{encoding:'utf8'}))
  const last=releases.filter(r=>!r.draft && !r.prerelease && stable.test(r.tag_name)
    && ['latest.yml','sofaTV-Setup.exe'].every(name=>r.assets.some(a=>a.name===name)))
    .map(r=>r.tag_name).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))[0]
  const files=last ? git('diff','--no-renames','--name-only',last,'HEAD','--') : ['desktop/']
  const desktop=plan(process.env.VERSION,process.env.NOTES,git('tag','--list'),files)
  appendFileSync(process.env.GITHUB_OUTPUT,'desktop='+desktop+'\n')
}
