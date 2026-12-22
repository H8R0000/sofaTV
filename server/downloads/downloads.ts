import { existsSync, linkSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, join, resolve, sep } from 'node:path'
import type { Download, EpisodeFile } from '../../shared/downloads.ts'
import { estimate } from '../../shared/downloads.ts'
import { canFit } from '../../shared/storage.ts'
import type { Library } from '../library/library.ts'

export type Api = (method:string,params:Record<string,string>)=>Promise<unknown>
type Job = Download & {hash:string}
type FileInfo = EpisodeFile & {progress:number,priority:number}
type Info = {hash:string,save_path:string,state:string,name:string}
export class DownloadError extends Error {}
function check(ok:unknown,message='Обновите список загрузок'):asserts ok {
  if (!ok) throw new DownloadError(message)
}
function video(f:EpisodeFile) {
  return /\.(mp4|mkv)$/i.test(f.name) && f.size>0 && Number.isSafeInteger(f.size) &&
    Number.isInteger(f.index) && f.index>=0 && !/[\\:\x00-\x1f]/.test(f.name) &&
    f.name.split('/').every(part=>part && !part.startsWith('.'))
}

export function downloads(library:Library,api:Api,publish:()=>void) {
  const root=realpathSync(library.folder)
  const journal=join(root,'.sofatv-download.json')
  let job:Job|null=existsSync(journal)?JSON.parse(readFileSync(journal,'utf8')):null
  function save(next:Job|null) {
    if (next) {
      writeFileSync(journal+'.tmp',JSON.stringify(next),{mode:0o600})
      renameSync(journal+'.tmp',journal)
    } else {
      unlinkSync(journal)
      if (job) {
        try { rmdirSync(folder(job)) } catch { /* Leave any remaining files intact. */ }
      }
    }
    job=next
  }
  const folder=(j:Job)=>join(root,'.torrent-'+j.id)
  const stage=(j:Job)=>join(root,'.publish-'+j.id)
  async function info(hash:string) {
    const list=await api('info',{hashes:hash}) as Info[]
    check(Array.isArray(list),'Ошибка ответа qBittorrent')
    return list.find(item=>item.hash.toLowerCase()===hash)
  }
  async function owned(j:Job) {
    const item=await info(j.hash)
    check(!item || resolve(item.save_path)===folder(j),'Раздача уже существует вне sofaTV')
    return item
  }
  async function contents(j:Job) {
    return await api('files',{hash:j.hash}) as FileInfo[]
  }
  async function command(body:unknown) {
    check(body && typeof body==='object' && 'action' in body)
    const {action}=body
    if (action==='add') {
      check(!job && 'magnet' in body && typeof body.magnet==='string')
      const magnet=body.magnet.trim()
      check(/^magnet:\?/i.test(magnet) && magnet.length<8192 && !/[\s\x00-\x1f]/.test(magnet),'Проверьте magnet-ссылку')
      const params=new URL(magnet).searchParams
      const hash=params.get('xt')?.match(/^urn:btih:([a-f0-9]{40})$/i)?.[1].toLowerCase()
      check(hash && params.getAll('xt').length===1,'Нужна magnet-ссылка с BTIH из 40 символов')
      check(!await info(hash),'Раздача уже есть в qBittorrent')
      const j:Job={id:crypto.randomUUID(),hash,phase:'metadata',files:[],progress:0,title:params.get('dn')?.slice(0,160)||'Загрузка'}
      mkdirSync(folder(j))
      save(j)
      await api('add',{urls:magnet,savepath:folder(j),autoTMM:'false',stopCondition:'MetadataReceived',paused:'false',stopped:'false'})
      return
    }
    const j=job
    check(j && 'id' in body && body.id===j.id && !['publishing','canceling'].includes(j.phase))
    const item=await owned(j)
    const hashes=j.hash
    if (action==='cancel') {
      if (!item) return save(null)
      save({...j,phase:'canceling'})
      return
    }
    check(item,'Раздача не найдена')
    if (action==='pause' && j.phase==='running') {
      await api('stop',{hashes})
      return save({...j,phase:'paused'})
    }
    check((action==='start' && j.phase==='select') || (action==='resume' && j.phase==='paused'))
    const all=await contents(j)
    const indices=action==='start' && 'indices' in body ? body.indices : j.files.map(f=>f.index)
    check(Array.isArray(indices) && indices.length,'Выберите серии')
    const files=j.files.filter(f=>indices.includes(f.index))
    check(files.length===indices.length && files.every(f=>all.some(a=>a.index===f.index && a.name===f.name && a.size===f.size)))
    const received=all.reduce((sum,f)=>sum+(indices.includes(f.index)?f.size*f.progress:0),0)
    check(canFit(library.storage().free,estimate(files)-received),'Недостаточно места с учётом обработки и резерва')
    for (const priority of [0,1]) {
      const id=all.filter(f=>Number(indices.includes(f.index))===priority).map(f=>f.index).join('|')
      if (id) await api('filePrio',{hash:hashes,id,priority:String(priority)})
    }
    const updated=await contents(j)
    check(updated.length===all.length && updated.every(f=>(f.priority>0)===indices.includes(f.index)),'Не удалось выбрать файлы')
    save({...j,phase:'paused',files})
    await api('start',{hashes})
    save({...j,phase:'running',files})
  }

  function stageFiles(j:Job) {
    const source=folder(j)
    const temp=stage(j)
    if (!existsSync(temp)) mkdirSync(temp)
    check(realpathSync(temp)===temp && realpathSync(source)===source)
    for (const f of j.files) {
      const path=resolve(source,f.name)
      check(video(f) && path.startsWith(source+sep) && realpathSync(path)===path,'Проверьте путь к файлу')
      const stat=lstatSync(path)
      check(stat.isFile() && stat.size===f.size,'Размер файла не совпадает')
      const dest=join(temp,String(f.index))
      if (!existsSync(dest)) mkdirSync(dest)
      check(realpathSync(dest)===dest)
      const file=join(dest,basename(f.name))
      if (!existsSync(file)) linkSync(path,file)
      const copy=lstatSync(file)
      check(copy.isFile() && stat.ino===copy.ino && stat.dev===copy.dev)
    }
  }

  async function tick() {
    const j=job
    if (!j) return
    const item=await owned(j)
    const hashes=j.hash
    if (j.phase==='publishing' || j.phase==='canceling') {
      if (item) return void await api('delete',{hashes,deleteFiles:'true'})
      if (j.phase==='publishing') {
        if (existsSync(stage(j))) renameSync(stage(j),join(root,j.id))
        publish()
      }
      return save(null)
    }
    check(item,'Ожидание qBittorrent')
    check(!['error','missingFiles','unknown'].includes(item.state),'Проверьте раздачу в qBittorrent')
    const stopped=/^(paused|stopped)/.test(item.state)
    if (j.phase==='metadata') {
      if (/metaDL/i.test(item.state)) return
      const all=await contents(j)
      if (!all.length) return
      if (!stopped) return void await api('stop',{hashes})
      const files=all.filter(video).map(({index,name,size})=>({index,name,size}))
      check(files.length,'В раздаче нет доступных MP4 или MKV')
      return save({...j,files,phase:'select',title:item.name})
    }
    if (j.phase!=='running') {
      if (!stopped) await api('stop',{hashes})
      return
    }
    const all=await contents(j)
    const picked=all.filter(f=>j.files.some(p=>p.index===f.index && p.size===f.size && p.name===f.name))
    check(picked.length===j.files.length,'Изменился состав раздачи')
    j.progress=picked.reduce((n,f)=>n+f.size*f.progress,0)/picked.reduce((n,f)=>n+f.size,0)
    if (picked.every(f=>f.progress===1) && !/checking|moving/i.test(item.state)) {
      if (!stopped) return void await api('stop',{hashes})
      stageFiles(j)
      save({...j,phase:'publishing'})
    } else if (stopped || !canFit(library.storage().free,0)) {
      if (!stopped) await api('stop',{hashes})
      save({...j,phase:'paused'})
    }
  }
  function status():Download|null {
    if (!job) return null
    const {hash,...publicJob}=job
    return publicJob
  }
  return {command,tick,status}
}
