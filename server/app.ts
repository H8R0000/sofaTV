import Fastify from 'fastify'
import websocket from '@fastify/websocket'
import staticFiles from '@fastify/static'
import { resolve } from 'node:path'
import { createWriteStream, existsSync, readdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { lstat, rename, rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import type { Readable } from 'node:stream'
import { initial, applyCommand, positionAt, subtitleCodes, type Snapshot } from '../shared/playback.ts'
import { openHistory } from './history.ts'
import { openRooms, Room } from './rooms.ts'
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

function animalName(taken:string[]) {
  const animals=['Fox','Otter','Panda','Lynx','Rabbit','Owl','Koala','Tiger','Penguin','Badger','Falcon','Wolf']
  const free=animals.filter(name=>!taken.includes(name))
  return free[Math.floor(Math.random()*free.length)] ?? 'Fox-'+crypto.randomUUID().slice(0,5)
}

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
  const {rooms,create}=openRooms(folder)
  const lobby=new Room('','')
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
  function remember({state,current}:Room) {
    const movie = movies.find(m => m.id === current)
    if (!movie) return
    const position = positionAt(state, Date.now())
    if (!position && !movie.progress) return
    movie.progress = {position, watchedAt: Date.now(), title:movie.rutube ? movie.title : undefined}
    history.save(movie.rutube ? movie.id : files.get(movie.id)!, movie.progress)
  }
  const checkpoint = setInterval(() => { for (const r of rooms.values()) if (r.state.playing) remember(r) }, 15000)
  checkpoint.unref()
  app.addHook('onClose', async () => {
    clearInterval(checkpoint)
    for (const r of rooms.values()) r.cancelStart()
  })
  function select(r:Room, id: string | null, resume = false) {
    if (id === r.current) return
    r.cancelStart()
    remember(r)
    r.current = id
    movies = movies.filter(m => !m.rutube || m.saved || m.progress || [...rooms.values()].some(other=>other.current===m.id))
    const position = resume ? movies.find(m => m.id === id)?.progress?.position ?? 0 : 0
    r.state = {...initial, position, revision: r.state.revision + 1}
  }
  function refresh() {
    const ids = new Map([...files].map(([id,name]) => [name,id]))
    const entries = readdirSync(folder, {withFileTypes:true})
    const sidecars=new Set(entries.filter(e=>e.isFile() && e.name.endsWith('.vtt')).map(e=>e.name))
    const streams=new Set(entries.filter(e=>e.isDirectory() && e.name.endsWith('.hls') &&
      existsSync(resolve(folder,e.name,'master.m3u8'))).map(e=>e.name))
    files.clear()
    movies = []
    for (const entry of entries) {
      const name = entry.name
      if (!entry.isFile() || !/^[^.].*\.mp4$/i.test(name)) continue
      const id = ids.get(name) ?? crypto.randomUUID()
      files.set(id, name)
      const title = name.replace(/\.mp4$/i, '').replace(/^movie-[a-f0-9-]{36}-?/i, '')
      const tracks=subtitleCodes.filter(code=>sidecars.has(name+'.'+code+'.vtt'))
      movies.push({id, title: title || 'Видео · ' + name.slice(6,12), bytes:statSync(resolve(folder,name)).size,
        stream:streams.has(name+'.hls') || undefined, subtitles:tracks.length ? tracks : undefined, progress:history.get(name)})
    }
    for (const id of saved.keys()) addLink(id)
    for (const id of history.keys()) if (/^rutube:[a-f0-9]{32}$/.test(id)) addLink(id)
    for (const r of rooms.values()) {
      if (r.current?.startsWith('rutube:')) addLink(r.current)
      else if (r.current && !files.has(r.current)) select(r,null)
    }
  }
  refresh()
  app.get<{Params:{id:string,part:string}}>('/video/:id/stream/:part',async(request,reply)=>{
    const {id,part}=request.params
    const name=files.get(id)
    if (!name || !movies.find(m=>m.id===id)?.stream ||
      !/^(?:master\.m3u8|(?:v|a\d+)(?:\.m3u8|-init\.mp4|-\d+\.m4s))$/.test(part))
      return reply.code(404).send()
    const root=resolve(folder,name+'.hls')
    if (!(await lstat(resolve(root,part)).catch(()=>null))?.isFile()) return reply.code(404).send()
    const type=part.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : part.startsWith('a') ? 'audio/mp4' : 'video/mp4'
    return reply.header('Cache-Control','no-store').type(type).sendFile(part,root)
  })
  app.get<{Params:{id:string,code:string}}>('/video/:id/subtitles/:code',async(request,reply)=>{
    const {id,code}=request.params
    const name=files.get(id)
    if (!name || !movies.find(m=>m.id===id)?.subtitles?.some(track=>track===code))
      return reply.code(404).send()
    return reply.header('Cache-Control','no-store').type('text/vtt; charset=utf-8').sendFile(name+'.'+code+'.vtt',folder)
  })
  app.get<{Params:{id:string}}>('/video/:id', async (request, reply) => {
    const name = files.get(request.params.id)
    if (!name) return reply.code(404).send()
    return reply.header('Cache-Control', 'no-store').type('video/mp4').sendFile(name, folder)
  })

  app.register(websocket, {options: {maxPayload: 32768}})
  app.register(async room => {
    const clients = room.websocketServer.clients
    const names = new WeakMap<object,string>()
    const sessions=new Map<object,{self:string,r:Room}>()
    let sequence=0
    const checked = new Map<string,number>()
    let loading = false
    async function loadCovers() {
      if (loading) return
      loading = true
      try {
        while (clients.size) {
          const pending = movies.filter(m=>m.rutube && (checked.get(m.id) ?? 0) <= Date.now())
          const item = pending.find(m=>[...rooms.values()].some(r=>r.current===m.id)) ?? pending[0]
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
    function broadcast(scope?:Room, creator?:object, created?:string) {
      const list=[...rooms.values()].map(({id,name,members})=>({id,name,count:members.size}))
      for (const client of clients) {
        const session=sessions.get(client)
        if (!session || client.readyState!==1 || (scope && session.r!==scope)) continue
        const {self,r}=session
        const {state,members,current,chat,voice}=r
        const snapshot:Snapshot={state,serverNow:Date.now(),names:Array.from(members.keys(),c=>names.get(c)!),
          viewers:members.size,current,movies,preparing:r.pending?.token ?? null,members:[...members.values()],chat,voice:[...voice],
          self,roomId:r.id || null,rooms:list,created:client===creator ? created : undefined}
        client.send(JSON.stringify(snapshot))
      }
      void loadCovers()
    }
    function start(r:Room) {
      if (!r.pending) return
      r.cancelStart()
      r.state=applyCommand(r.state,{type:'play'},Date.now())
      broadcast(r)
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
        const id=[...files].find(([,file])=>file===name)![0]
        broadcast()
        return reply.code(201).send({id})
      } finally {
        uploading = false
        await rm(temp, {force:true})
      }
    })
    room.get<{Querystring:{room?:string}}>('/room', {websocket: true}, (socket,request) => {
      const self=crypto.randomUUID()
      const r=rooms.get(request.query.room ?? '') ?? lobby
      const {members,voice,chat}=r
      const fallback=animalName(Array.from(members.keys(),c=>names.get(c)!))
      names.set(socket,fallback)
      sessions.set(socket,{self,r})
      if (r!==lobby) {
        members.set(socket,self)
      }
      socket.on('message', raw => {
        let input: unknown
        try { input = JSON.parse(raw.toString()) } catch { return }
        if (!input || typeof input !== 'object' || !('type' in input)) return
        if (input.type === 'name' && 'name' in input && typeof input.name === 'string') {
          names.set(socket,input.name.trim().slice(0,24) || fallback)
          return broadcast()
        }
        if (input.type === 'refresh') {
          refresh()
          return broadcast()
        }
        if (r===lobby) {
          if (input.type==='create' && 'name' in input && typeof input.name==='string') {
            try {
              const created=create(input.name)
              broadcast(undefined,socket,created.id)
            } catch (error) {
              socket.send(JSON.stringify({error:(error as Error).message}))
            }
          }
          return
        }
        const {current,state}=r
        if (input.type==='voice' && 'enabled' in input && typeof input.enabled==='boolean') {
          if (!input.enabled) {
            if (voice.has(self)) voice.clear()
          }
          else if (voice.size<2) voice.add(self)
          return broadcast(r)
        }
        if (input.type==='signal' && 'target' in input && 'data' in input) {
          if (!voice.has(self) || typeof input.target!=='string' || input.target===self || !voice.has(input.target)) return
          for (const client of clients) {
            if (members.get(client)===input.target && client.readyState===1)
              client.send(JSON.stringify({type:'signal',from:self,data:input.data}))
          }
          return
        }
        if (input.type==='chat' && 'text' in input && typeof input.text==='string') {
          const text=input.text.trim()
          if (!text || text.length>500) return
          chat.push({id:++sequence,author:self,name:names.get(socket)!,text})
          if (chat.length>50) chat.shift()
          return broadcast(r)
        }
        if (input.type === 'open' && 'url' in input) {
          const video = rutubeId(input.url)
          if (!video) return
          const id = 'rutube:' + video
          addLink(id)
          select(r,id)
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
          if ('onlyIfEmpty' in input && input.onlyIfEmpty && current) return
          if (input.id === null || (typeof input.id === 'string' && movies.some(m => m.id === input.id))) {
            select(r,input.id, 'resume' in input && input.resume === true)
            broadcast(r)
          }
          return
        }
        if (!current || input.id !== current) return
        if (input.type==='prepare' && files.has(current) && !state.playing && !r.pending) {
          r.pending={token:crypto.randomUUID(),waiting:new Set(members.values()),
            timer:setTimeout(()=>start(r),6000)}
          return broadcast(r)
        }
        if (input.type==='ready' && r.pending && 'token' in input && input.token===r.pending.token) {
          r.pending.waiting.delete(self)
          if (!r.pending.waiting.size) start(r)
          return
        }
        const updated = applyCommand(state, input, Date.now())
        if (state !== updated) {
          r.cancelStart()
          r.state = updated
          if (input.type === 'pause') remember(r)
          broadcast(r)
        }
      })
      socket.on('close', () => {
        sessions.delete(socket)
        if (r===lobby) return
        members.delete(socket)
        if (voice.has(self)) voice.clear()
        r.pending?.waiting.delete(self)
        if (!members.size) {
          r.cancelStart()
          if (r.state.playing) r.state = applyCommand(r.state, {type:'pause'}, Date.now())
          remember(r)
          chat.length=0
        } else if (r.pending && !r.pending.waiting.size) {
          start(r)
        }
        broadcast()
      })
      broadcast()
    })
  })
  return app
}
