import Fastify from 'fastify'
import websocket from '@fastify/websocket'
import staticFiles from '@fastify/static'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { registerAccess, type Access } from './access.ts'
import { openLibrary } from './library/library.ts'
import { rutubeInfo } from './library/rutube.ts'
import { registerVideo } from './library/video.ts'
import { registerUpload } from './library/upload.ts'
import { registerRemoval } from './library/removal.ts'
import { registerImports } from './media/imports.ts'
import { openRooms } from './room/rooms.ts'
import { registerRoomSocket } from './room/socket.ts'
import { registerDownloads } from './downloads/routes.ts'
import type { Api } from './downloads/downloads.ts'

export function createApp(folder: string, access?:Access, lookup = rutubeInfo, torrent?:{api?:Api,demo?:boolean}) {
  const app = Fastify()
  const root=process.env.SOFATV_HOME ? resolve(process.env.SOFATV_HOME,'current') : resolve(import.meta.dirname,'..')
  const dist=resolve(root,'client/dist')
  let until=0
  const draining=()=>Date.now()<until
  let transferring=()=>true
  app.addHook('onRequest',async(_,reply)=>{
    if (draining()) return reply.code(503).send()
  })
  registerAccess(app, access)
  app.register(staticFiles, { root: dist, serve: existsSync(dist) })

  const store = openRooms(folder)
  const library = openLibrary(folder, store.rooms, lookup)
  registerVideo(app, library)
  const checkpoint = setInterval(() => {
    for (const room of store.rooms.values()) if (room.state.playing) library.remember(room)
  }, 15000)
  checkpoint.unref()
  app.addHook('onClose', async () => {
    clearInterval(checkpoint)
    for (const room of store.rooms.values()) room.cancelStart()
  })

  app.register(websocket, {options: {maxPayload: 32768}})
  app.register(async scope => {
    const broadcast = registerRoomSocket(scope, store, library, () => processImports(true), access?.https ? folder : undefined, draining)
    const processImports = registerImports(scope, library, () => broadcast())
    function onUpload() {
      broadcast()
      processImports()
    }
    const uploading=registerUpload(scope, library, onUpload)
    registerRemoval(scope, library, broadcast)
    const downloading=registerDownloads(scope, library, torrent?.api, !!torrent?.demo, () => {
      library.refresh()
      onUpload()
    })
    transferring=()=>uploading() || downloading()
  })
  return Object.assign(app,{prepareUpdate(){
    if (draining() || transferring() || [...library.imports.values()].some(job=>!job.problem)) return false
    for (const room of store.rooms.values()) {
      if (room.watching.size || room.voice.size || room.pending || room.state.playing) return false
    }
    // Close the race between the idle check and systemd restart. Recover if the updater dies.
    until=Date.now()+15000
    return true
  }})
}
