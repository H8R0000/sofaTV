import type { FastifyInstance } from 'fastify'
import { createWriteStream } from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { Readable } from 'node:stream'
import { canFit } from '../../shared/storage.ts'
import type { Library } from './library.ts'

function uploadName(header: unknown,mkv:boolean) {
  let name = ''
  try { name = decodeURIComponent(String(header ?? '')) } catch { /* use fallback */ }
  const title = name.replace(/\.(mp4|mkv)$/i, '').replace(/[^\p{L}\p{N} ._()-]/gu, ' ').trim().slice(0, 90)
  return 'movie-' + crypto.randomUUID() + '-' + (title || 'Видео') + (mkv ? '.mkv' : '.mp4')
}

export function registerUpload(app: FastifyInstance, library: Library, onUpload: () => void) {
  const {folder, imports, files, storage, refresh} = library
  let uploading = false
  app.addContentTypeParser(['video/mp4','video/x-matroska'], (_, stream, done) => done(null, stream))
  app.put<{Body: Readable}>('/video', async (request, reply) => {
    if (uploading) return reply.code(409).send()
    if (!request.headers.origin) return reply.code(403).send()
    const size = Number(request.headers['content-length'])
    if (!size || size > 16 * 1024 ** 3) return reply.code(413).send()
    if (!canFit(storage().free,size)) return reply.code(507).send()
    const temp = resolve(folder, crypto.randomUUID() + '.part')
    const mkv=request.headers['content-type']?.split(';')[0].trim().toLowerCase()==='video/x-matroska'
    const name = uploadName(request.headers['x-file-name'],mkv)
    const target = resolve(folder, name)
    uploading = true
    try {
      await pipeline(request.body, createWriteStream(temp, {flags:'wx'}))
      await rename(temp, target)
      refresh()
      const id=mkv ? imports.get(name)?.id : [...files].find(([,file])=>file===name)![0]
      onUpload()
      return reply.code(201).send({id})
    } finally {
      uploading = false
      await rm(temp, {force:true})
    }
  })
  return ()=>uploading
}
