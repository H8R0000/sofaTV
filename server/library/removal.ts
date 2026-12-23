import { createHash } from 'node:crypto'
import { lstatSync, readdirSync, realpathSync, rmdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { Library } from './library.ts'
import { streamPart } from './video.ts'

function plan(library:Library, ids:string[]) {
  const root=realpathSync(library.folder)
  const hash=createHash('sha256')
  let bytes=0
  const items=ids.map(id=>{
    const movie=library.movies.find(m=>m.id===id)
    const name=movie?.pending && movie.problem
      ? [...library.imports].find(([,item])=>item===movie)?.[0]
      : library.files.get(id)
    if (!name || !movie) throw new Error()
    const path=join(root,name)
    if (realpathSync(path)!==path) throw new Error()
    const files=(movie.subtitles ?? []).map(code=>path+'.'+code+'.vtt')
    const stream=movie.stream ? path+'.hls' : undefined
    if (stream) {
      if (!lstatSync(stream).isDirectory()) throw new Error()
      for (const part of readdirSync(stream).sort()) {
        if (!streamPart.test(part)) throw new Error()
        files.push(join(stream,part))
      }
    }
    hash.update(id)
    for (const file of [path,...files]) {
      const stat=lstatSync(file)
      if (!stat.isFile()) throw new Error()
      hash.update(JSON.stringify([file,stat.ino,stat.size,stat.mtimeMs]))
      bytes+=stat.size
    }
    return {name,path,files,stream}
  })
  return {items,bytes,version:hash.digest('hex')}
}

export function registerRemoval(app:FastifyInstance, library:Library, broadcast:()=>void) {
  app.route<{Body:{ids:string[],version?:string}}>({
    method:['POST','DELETE'], url:'/video/removal',
    async handler(request,reply) {
      const {ids,version}=request.body ?? {}
      if (!Array.isArray(ids) || !ids.length || new Set(ids).size!==ids.length)
        return reply.code(400).send({error:'Выберите видео'})
      if (ids.some(library.inUse))
        return reply.code(409).send({error:'Сначала закройте видео во всех комнатах'})
      let selection
      try { selection=plan(library,ids) }
      catch { return reply.code(409).send({error:'Проверьте файлы на сервере и обновите медиатеку'}) }
      if (request.method==='POST') return {bytes:selection.bytes,version:selection.version}
      if (version!==selection.version) return reply.code(409).send({error:'Состав файлов изменился. Повторите выбор'})
      try {
        for (const item of selection.items) {
          for (const file of item.files) unlinkSync(file)
          if (item.stream) rmdirSync(item.stream)
          unlinkSync(item.path)
          library.forget(item.name)
        }
        return {ok:true}
      } catch {
        return reply.code(500).send({error:'Не все файлы удалось удалить. Проверьте медиатеку'})
      } finally {
        library.refresh()
        broadcast()
      }
    }
  })
}
