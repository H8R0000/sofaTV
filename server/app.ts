import Fastify from 'fastify'
import websocket from '@fastify/websocket'
import staticFiles from '@fastify/static'
import { resolve } from 'node:path'
import { createWriteStream, existsSync, readdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import type { Readable } from 'node:stream'
import { initial, applyCommand, positionAt, type Snapshot } from '../shared/playback.ts'
import { openHistory } from './history.ts'
import { statSync } from 'node:fs'
import { rutubeInfo } from './rutube.ts'
import { rutubeId } from '../shared/sources.ts'

function uploadName(header: unknown) {
  let name = ''
  try { name = decodeURIComponent(String(header ?? '')) } catch { /* use fallback */ }
  const title = name.replace(/\.mp4$/i, '').replace(/[^\p{L}\p{N} _()-]/gu, ' ').trim().slice(0, 60)
  return 'movie-' + crypto.randomUUID() + '-' + (title || 'Видео') + '.mp4'
}

type Access = {host:string,token:string,https?:false} | {host:string,https:true}

export function createApp(folder: string, access?:Access, lookup = rutubeInfo) {
  const app = Fastify()
  const dist = resolve(import.meta.dirname, '../client/dist')
  app.addHook('onRequest', async (request, reply) => {
    const { host, origin } = request.headers
    const allowed = access ? host === access.host : /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host ?? '')
    const expectedOrigin = (access?.https ? 'https://' : 'http://') + host
    if (!allowed || (origin && origin !== expectedOrigin)) return reply.code(403).send()
    if (!access) return
    reply.header('Cache-Control','no-store')
    if (access.https) {
      // Serve strips client-supplied identity headers. Keep this listener on loopback.
      const login = request.headers['tailscale-user-login']
      if (typeof login !== 'string' || !login.trim()) {
        return reply.code(403).type('text/plain; charset=utf-8').send('Войдите в Tailscale')
      }
      if (request.method === 'GET' && request.url.startsWith('/join/')) {
        return reply.header('Referrer-Policy','no-referrer').redirect('/')
      }
      return
    }
    if (request.method === 'GET' && request.url === '/join/' + access.token) {
      return reply.header('Referrer-Policy','no-referrer')
        .header('Set-Cookie','sofaTV=' + access.token + '; Path=/; HttpOnly; SameSite=Strict')
        .redirect('/')
    }
    if (!request.headers.cookie?.split(/;\s*/).includes('sofaTV='+access.token)) {
      return reply.code(403).type('text/plain; charset=utf-8').send('Откройте ссылку из терминала sofaTV')
    }
  })
  app.register(staticFiles, { root: dist, serve: existsSync(dist) })
  const files = new Map<string, string>()
  let movies: Snapshot['movies'] = []
  let current: string | null = null
  let state = initial
  const history = openHistory(folder)
  const linksFile = resolve(folder, '.sofatv-links.json')
  const saved = new Map<string,string>()
  const titles = new Map<string,string>()
  const posters = new Map<string,string>()
  try {
    if (existsSync(linksFile)) {
      for (const [id,title] of JSON.parse(readFileSync(linksFile,'utf8'))) {
        if (/^rutube:[a-f0-9]{32}$/.test(id) && typeof title === 'string') saved.set(id,title)
      }
    }
  } catch {
    console.warn('Не удалось прочитать сохранённые ссылки')
  }
  function saveLink(id:string, title:string) {
    const next = new Map(saved).set(id,title)
    writeFileSync(linksFile + '.tmp', JSON.stringify([...next]))
    renameSync(linksFile + '.tmp', linksFile)
    saved.set(id,title)
  }
  function addLink(id: string) {
    if (movies.some(m => m.id === id)) return
    const rutube = id.slice(7)
    const progress = history.get(id)
    const title = [titles.get(id),progress?.title,saved.get(id)]
      .find(t=>t && !/^RUTUBE · [a-f0-9]{8}$/i.test(t) && t !== 'Видео RUTUBE') ?? 'Видео RUTUBE'
    movies.push({id, rutube, title, poster:posters.get(id), saved:saved.has(id), progress})
  }
  function remember() {
    const movie = movies.find(m => m.id === current)
    if (!movie) return
    const position = positionAt(state, Date.now())
    if (!position && !movie.progress) return
    movie.progress = {position, watchedAt: Date.now(), title:movie.rutube ? movie.title : undefined}
    history.save(movie.rutube ? movie.id : files.get(movie.id)!, movie.progress)
  }
  const checkpoint = setInterval(() => { if (state.playing) remember() }, 15000)
  checkpoint.unref()
  app.addHook('onClose', async () => { clearInterval(checkpoint) })
  function select(id: string | null, resume = false) {
    if (id === current) return
    remember()
    movies = movies.filter(m => !m.rutube || m.id === id || m.saved || m.progress)
    current = id
    const position = resume ? movies.find(m => m.id === id)?.progress?.position ?? 0 : 0
    state = {...initial, position, revision: state.revision + 1}
  }
  function refresh() {
    const ids = new Map([...files].map(([id,name]) => [name,id]))
    const entries = readdirSync(folder, {withFileTypes:true})
    files.clear()
    movies = []
    for (const entry of entries) {
      const name = entry.name
      if (!entry.isFile() || !/^[^.].*\.mp4$/i.test(name)) continue
      const id = ids.get(name) ?? crypto.randomUUID()
      files.set(id, name)
      const title = name.replace(/\.mp4$/i, '').replace(/^movie-[a-f0-9-]{36}-?/i, '')
      movies.push({id, title: title || 'Видео · ' + name.slice(6,12), bytes:statSync(resolve(folder,name)).size, progress:history.get(name)})
    }
    for (const id of saved.keys()) addLink(id)
    for (const id of history.keys()) if (/^rutube:[a-f0-9]{32}$/.test(id)) addLink(id)
    if (current?.startsWith('rutube:')) addLink(current)
    else if (current && !files.has(current)) select(null)
  }
  refresh()
  app.get<{Params:{id:string}}>('/video/:id', async (request, reply) => {
    const name = files.get(request.params.id)
    if (!name) return reply.code(404).send()
    return reply.header('Cache-Control', 'no-store').type('video/mp4').sendFile(name, folder)
  })

  app.register(websocket, {options: {maxPayload: 1024}})
  app.register(async room => {
    const clients = room.websocketServer.clients
    const names = new WeakMap<object,string>()
    const checked = new Map<string,number>()
    let loading = false
    async function loadCovers() {
      if (loading) return
      loading = true
      try {
        while (clients.size) {
          const pending = movies.filter(m=>m.rutube && (checked.get(m.id) ?? 0) <= Date.now())
          const item = pending.find(m=>m.id===current) ?? pending[0]
          if (!item?.rutube) break
          const {id,rutube} = item
          const info = await lookup(rutube)
          checked.set(id,Date.now()+(info ? 3600000 : 60000))
          const movie = movies.find(m=>m.id===id)
          if (!info || !movie) continue
          titles.set(id,info.title)
          movie.title = info.title
          if (info.poster) {
            posters.set(id,info.poster)
            movie.poster = info.poster
          }
          if (movie.progress && movie.progress.title !== info.title) {
            movie.progress = {...movie.progress,title:info.title}
            history.save(id,movie.progress)
          }
          if (movie.saved && saved.get(id)!==info.title) {
            try { saveLink(id,info.title) } catch { console.warn('Не удалось сохранить название RUTUBE') }
          }
          broadcast()
        }
      } finally { loading = false }
    }
    function broadcast() {
      const snapshot: Snapshot = {state, serverNow:Date.now(), names:Array.from(clients,c=>names.get(c) || 'Гость'), viewers: clients.size, current, movies}
      const payload = JSON.stringify(snapshot)
      for (const client of clients) if (client.readyState === 1) client.send(payload)
      void loadCovers()
    }
    let uploading = false
    room.addContentTypeParser('video/mp4', (_, stream, done) => done(null, stream))
    room.put<{Body: Readable}>('/video', async (request, reply) => {
      if (uploading) return reply.code(409).send()
      if (!request.headers.origin) return reply.code(403).send()
      const size = Number(request.headers['content-length'])
      if (!size || size > 16 * 1024 ** 3) return reply.code(413).send()
      const temp = resolve(folder, crypto.randomUUID() + '.part')
      const name = uploadName(request.headers['x-file-name'])
      const target = resolve(folder, name)
      uploading = true
      try {
        await pipeline(request.body, createWriteStream(temp, {flags:'wx'}))
        await rename(temp, target)
        refresh()
        if (!current) select([...files].find(([,file]) => file === name)![0])
        broadcast()
        return reply.code(201).send()
      } finally {
        uploading = false
        await rm(temp, {force:true})
      }
    })
    room.get('/room', {websocket: true}, socket => {
      socket.on('message', raw => {
        let input: unknown
        try { input = JSON.parse(raw.toString()) } catch { return }
        if (!input || typeof input !== 'object' || !('type' in input)) return
        if (input.type === 'name' && 'name' in input && typeof input.name === 'string') {
          names.set(socket,input.name.trim().slice(0,24))
          return broadcast()
        }
        if (input.type === 'refresh') {
          refresh()
          return broadcast()
        }
        if (input.type === 'open' && 'url' in input) {
          const video = rutubeId(input.url)
          if (!video) return
          const id = 'rutube:' + video
          addLink(id)
          select(id)
          return broadcast()
        }
        if (!('id' in input)) return
        if ((input.type === 'save' || input.type === 'title') && input.id === current && current?.startsWith('rutube:')) {
          const id = current
          const movie = movies.find(m => m.id === id)!
          if (input.type === 'title') {
            if (!('title' in input) || typeof input.title !== 'string') return
            const title = input.title.trim().slice(0,140)
            if (!title || title === movie.title) return
            titles.set(id,title)
            movie.title = title
            if (!movie.saved) return broadcast()
          } else if (movie.saved) return broadcast()
          try {
            saveLink(id,movie.title)
            movie.saved = true
          } catch {
            socket.send(JSON.stringify({error:'Не удалось сохранить ссылку'}))
          }
          return broadcast()
        }
        if (input.type === 'select') {
          if (input.id === null || (typeof input.id === 'string' && movies.some(m => m.id === input.id))) {
            select(input.id, 'resume' in input && input.resume === true)
            broadcast()
          }
          return
        }
        if (!current || input.id !== current) return
        const updated = applyCommand(state, input, Date.now())
        if (state !== updated) {
          state = updated
          if (input.type === 'pause') remember()
          broadcast()
        }
      })
      socket.on('close', () => {
        if (!clients.size) {
          if (state.playing) state = applyCommand(state, {type:'pause'}, Date.now())
          remember()
        }
        broadcast()
      })
      broadcast()
    })
  })
  return app
}
