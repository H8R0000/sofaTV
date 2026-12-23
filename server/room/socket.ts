import type { FastifyInstance } from 'fastify'
import { applyCommand, type Snapshot } from '../../shared/playback.ts'
import { rutubeId } from '../../shared/sources.ts'
import type { Library } from '../library/library.ts'
import { Room, type openRooms } from './rooms.ts'
import { isAvatar } from '../../shared/avatars.ts'

function animalName(taken:string[]) {
  const animals=['Fox','Otter','Panda','Lynx','Rabbit','Owl','Koala','Tiger','Penguin','Badger','Falcon','Wolf']
  const free=animals.filter(name=>!taken.includes(name))
  return free[Math.floor(Math.random()*free.length)] ?? 'Fox-'+crypto.randomUUID().slice(0,5)
}

export function registerRoomSocket(app: FastifyInstance, store: ReturnType<typeof openRooms>,
  library: Library, retryImports: () => void) {
  const {rooms, create} = store
  const {remember, select, refresh, files, addLink} = library
  const lobby=new Room('','')
  const clients = app.websocketServer.clients
  const names = new WeakMap<object,string>()
  const avatars = new WeakMap<object,number>()
  const sessions=new Map<object,{self:string,r:Room}>()
  let sequence=0

  function broadcast(scope?:Room, creator?:object, created?:string) {
    const list=[...rooms.values()].map(({id,name,members,current})=>({id,name,count:members.size,current}))
    for (const client of clients) {
      const session=sessions.get(client)
      if (!session || client.readyState!==1 || (scope && session.r!==scope)) continue
      const {self,r}=session
      const {state,members,current,chat,voice}=r
      const snapshot:Snapshot={state,serverNow:Date.now(),names:Array.from(members.keys(),c=>names.get(c)!),
        avatars:Array.from(members.keys(),c=>avatars.get(c) ?? null),
        viewers:members.size,current,movies:library.movies,preparing:r.pending?.token ?? null,members:[...members.values()],chat,voice:[...voice],
        self,presenter:r.presenter,roomId:r.id || null,rooms:list,created:client===creator ? created : undefined}
      client.send(JSON.stringify(snapshot))
    }
    void library.loadCovers(() => clients.size > 0, broadcast)
  }
  function start(r:Room) {
    if (!r.pending) return
    r.cancelStart()
    r.state=applyCommand(r.state,{type:'play'},Date.now())
    broadcast(r)
  }

  function stopWatching(r:Room,self:string) {
    if (!r.watching.delete(self)) return
    r.pending?.waiting.delete(self)
    if (!r.watching.size) {
      r.cancelStart()
      if (r.state.playing) r.state=applyCommand(r.state,{type:'pause'},Date.now())
      remember(r)
    } else if (r.pending && !r.pending.waiting.size) start(r)
  }

  app.get<{Querystring:{room?:string,viewing?:string}}>('/room', {websocket: true}, (socket,request) => {
    const self=crypto.randomUUID()
    const r=rooms.get(request.query.room ?? '') ?? lobby
    const {members,voice,chat}=r
    const fallback=animalName(Array.from(members.keys(),c=>names.get(c)!))
    names.set(socket,fallback)
    sessions.set(socket,{self,r})
    if (r!==lobby) {
      members.set(socket,self)
      if (request.query.viewing!=='0') r.watching.add(self)
    }
    socket.on('message', raw => {
      let input: unknown
      try { input = JSON.parse(raw.toString()) } catch { return }
      if (!input || typeof input !== 'object' || !('type' in input)) return
      if (input.type === 'name' && 'name' in input && typeof input.name === 'string') {
        names.set(socket,input.name.trim().slice(0,24) || fallback)
        if ('avatar' in input && isAvatar(input.avatar)) avatars.set(socket,input.avatar)
        return broadcast()
      }
      if (input.type === 'refresh') {
        refresh()
        retryImports()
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
      if (input.type==='viewing' && 'enabled' in input && typeof input.enabled==='boolean') {
        if (input.enabled) r.watching.add(self)
        else stopWatching(r,self)
        return broadcast(r)
      }
      if (input.type==='voice' && 'enabled' in input && typeof input.enabled==='boolean') {
        if (!input.enabled) r.leaveCall(self)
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
        chat.push({id:++sequence,author:self,name:names.get(socket)!,avatar:avatars.get(socket),text})
        if (chat.length>50) chat.shift()
        return broadcast(r)
      }
      if (input.type==='screen' && 'enabled' in input && typeof input.enabled==='boolean') {
        if (input.enabled && voice.has(self) && !r.presenter) {
          r.cancelStart()
          if (current) {
            r.state=applyCommand(state,{type:'pause'},Date.now())
            remember(r)
          }
          r.presenter=self
        } else if (!input.enabled && r.presenter===self) r.presenter=null
        return broadcast(r)
      }
      if (r.presenter) return
      if ((input.type==='open' || input.type==='select') && 'expected' in input && input.expected!==current) {
        socket.send(JSON.stringify({error:'В комнате уже изменили фильм. Выберите его заново.'}))
        return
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
        let title: string | undefined
        if (input.type === 'title') {
          if (!('title' in input) || typeof input.title !== 'string') return
          title = input.title.trim().slice(0,140)
        }
        try {
          if (!library.updateLink(current, title)) return
        } catch {
          socket.send(JSON.stringify({error:'Не удалось сохранить ссылку'}))
        }
        return broadcast()
      }
      if (input.type === 'select') {

        if ('onlyIfEmpty' in input && input.onlyIfEmpty && current) return
        if (input.id === null || (typeof input.id === 'string' && library.movies.some(m => m.id === input.id && !m.pending))) {
          select(r,input.id, 'resume' in input && input.resume === true)
          broadcast()
        }
        return
      }
      if (!current || input.id !== current) return
      if (input.type==='prepare' && files.has(current) && !state.playing && !r.pending) {
        r.pending={token:crypto.randomUUID(),waiting:new Set(r.watching),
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
      r.leaveCall(self)
      stopWatching(r,self)
      if (!members.size) chat.length=0
      broadcast()
    })
    broadcast()
  })
  return broadcast
}
