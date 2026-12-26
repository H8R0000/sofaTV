import type { FastifyInstance } from 'fastify'
import type { Library } from '../library/library.ts'
import { downloads, DownloadError, type Api } from './downloads.ts'

function message(error:unknown) {
  return error instanceof DownloadError ? error.message : 'Проверьте соединение с qBittorrent и доступ к файлам'
}

export function registerDownloads(app:FastifyInstance,library:Library,api:Api|undefined,demo:boolean,publish:()=>void) {
  const queue=api && downloads(library,api,publish)
  const path='/video/downloads/state'
  let error=''
  const state=()=>({enabled:!!queue,demo,job:queue?.status()??null,free:library.storage().free,error})
  app.get(path,async(_,reply)=>reply.header('Cache-Control','no-store').send(state()))
  if (!queue) return ()=>false
  let pending:Promise<void>|undefined
  function tick() {
    if (pending || !queue!.status()) return
    pending=queue!.tick().then(()=>{error=''},e=>{error=message(e)}).finally(()=>{pending=undefined})
  }
  const timer=setInterval(tick,2000)
  timer.unref()
  app.addHook('onClose',async()=>{clearInterval(timer);await pending})
  app.post(path,{bodyLimit:16384},async(req,reply)=>{
    if (!req.headers.origin || req.headers['content-type']?.split(';')[0]!=='application/json') return reply.code(403).send()
    if (pending) await pending.catch(()=>{})
    if (pending) return reply.code(409).send({error:'Попробуйте ещё раз'})
    pending=queue.command(req.body)
    try {
      await pending
      error=''
      return reply.send(state())
    } catch(e) {
      return reply.code(400).send({error:message(e)})
    } finally {pending=undefined}
  })
  return ()=>{
    const job=queue.status()
    return !!pending || !!job && job.phase!=='paused' && job.phase!=='select'
  }
}
