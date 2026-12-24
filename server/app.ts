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
  const dist = resolve(import.meta.dirname, '../client/dist')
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
    const broadcast = registerRoomSocket(scope, store, library, () => processImports(true), access?.https ? folder : undefined)
    const processImports = registerImports(scope, library, () => broadcast())
    function onUpload() {
      broadcast()
      processImports()
    }
    registerUpload(scope, library, onUpload)
    registerRemoval(scope, library, broadcast)
    registerDownloads(scope, library, torrent?.api, !!torrent?.demo, () => {
      library.refresh()
      onUpload()
    })
  })
  return app
}
