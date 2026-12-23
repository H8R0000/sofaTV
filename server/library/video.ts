import type { FastifyInstance } from 'fastify'
import { lstat } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Library } from './library.ts'
import { previewCache } from '../media/preview.ts'

export const streamPart=/^(?:master\.m3u8|(?:v|a\d+)(?:\.m3u8|-init\.mp4|-\d+\.m4s))$/

export function registerVideo(app: FastifyInstance, library: Library) {
  const {folder, files, storage} = library
  const preview=previewCache()
  app.get<{Params:{id:string}}>('/video/:id/preview',async(request,reply)=>{
    const {id}=request.params
    const name=files.get(id)
    if (!name) return reply.code(404).send()
    const file=resolve(folder,name)
    const stat=await lstat(file).catch(()=>null)
    if (!stat?.isFile()) return reply.code(404).send()
    const tag='"'+[id,stat.ino,stat.size,stat.mtimeMs].join('-')+'"'
    reply.header('Cache-Control','private, no-cache')
    if (request.headers['if-none-match']===tag) return reply.header('ETag',tag).code(304).send()
    try {
      const {image,duration}=await preview(tag,file)
      if (files.get(id)!==name) return reply.code(404).send()
      return reply.header('ETag',tag).header('X-Video-Duration',duration).type('image/jpeg').send(image)
    } catch (error) {
      return reply.code((error as NodeJS.ErrnoException).code==='ENOENT'?503:422).send()
    }
  })
  app.get('/video/storage',async(_,reply)=>reply.header('Cache-Control','no-store').send(storage()))
  app.get<{Params:{id:string,part:string}}>('/video/:id/stream/:part',async(request,reply)=>{
    const {id,part}=request.params
    const name=files.get(id)
    if (!name || !library.movies.find(m=>m.id===id)?.stream || !streamPart.test(part))
      return reply.code(404).send()
    const root=resolve(folder,name+'.hls')
    if (!(await lstat(resolve(root,part)).catch(()=>null))?.isFile()) return reply.code(404).send()
    const type=part.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : part.startsWith('a') ? 'audio/mp4' : 'video/mp4'
    return reply.header('Cache-Control','no-store').type(type).sendFile(part,root)
  })
  app.get<{Params:{id:string,code:string}}>('/video/:id/subtitles/:code',async(request,reply)=>{
    const {id,code}=request.params
    const name=files.get(id)
    if (!name || !library.movies.find(m=>m.id===id)?.subtitles?.some(track=>track===code))
      return reply.code(404).send()
    return reply.header('Cache-Control','no-store').type('text/vtt; charset=utf-8').sendFile(name+'.'+code+'.vtt',folder)
  })
  app.get<{Params:{id:string}}>('/video/:id', async (request, reply) => {
    const name = files.get(request.params.id)
    if (!name) return reply.code(404).send()
    return reply.header('Cache-Control', 'no-store').type('video/mp4').sendFile(name, folder)
  })
}
