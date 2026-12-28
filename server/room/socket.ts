import type { FastifyInstance } from 'fastify'
import { createHash } from 'node:crypto'
import { applyCommand, type Snapshot } from '../../shared/playback.ts'
import { changeAmbience } from '../../shared/ambience.ts'
import { rutubeId } from '../../shared/sources.ts'
import type { Library } from '../library/library.ts'
import { Room, type openRooms } from './rooms.ts'
import { isAvatar } from '../../shared/avatars.ts'
import { prioritize } from '../../shared/imports.ts'
import { openProfiles, presence, type Session } from './profiles.ts'

function animalName(taken:string[]) {
  const animals=['Fox','Otter','Panda','Lynx','Rabbit','Owl','Koala','Tiger','Penguin','Badger','Falcon','Wolf']
  const free=animals.filter(name=>!taken.includes(name))
  return free[Math.floor(Math.random()*free.length)] ?? 'Fox-'+crypto.randomUUID().slice(0,5)
}

export function registerRoomSocket(app: FastifyInstance, store: ReturnType<typeof openRooms>,
  library: Library, retryImports: () => void, profileFolder?:string, draining=()=>false) {
  const {rooms, create} = store
  const {remember, select, refresh, files, addLink} = library
  const lobby=new Room('','')
  const clients = app.websocketServer.clients
  const profiles=openProfiles(profileFolder)
  const sessions=new Map<object,Session>()
  const memberNames=(r:Room)=>Array.from(r.members.keys(),c=>sessions.get(c)!.profile.name)
  const waiting=new WeakSet<object>()
  const heartbeat=setInterval(()=>{
    for (const client of clients) {
      if (client.readyState!==1) continue
      if (waiting.has(client)) client.terminate()
      else {
        waiting.add(client)
        client.ping()
      }
    }
  },30000)
  heartbeat.unref()
  app.addHook('onClose',async()=>{clearInterval(heartbeat)})
  let sequence=0

  function broadcast(scope?:Room, creator?:object, created?:string) {
    const list=[...rooms.values()].map(({id,name,members,current})=>({id,name,count:members.size,current}))
    for (const client of clients) {
      const session=sessions.get(client)
      if (!session || client.readyState!==1 || (scope && session.r!==scope)) continue
      const {self,r}=session
      const {state,members,current,chat,voice}=r
      const snapshot:Snapshot={state,serverNow:Date.now(),names:memberNames(r),
        ambience:r.ambience,
        reserved:!!r.invitation,
        invitation:r.invitation?.from===self || r.invitation?.to===session.profile.id ? r.invitation : null,
        avatars:Array.from(members.keys(),c=>sessions.get(c)!.profile.avatar ?? null),
        profileId:session.profile.id,remoteProfile:!!profileFolder,presence:presence(r,sessions.values(),profiles.saved.values()),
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

  app.get<{Querystring:{room?:string,viewing?:string,browser?:string}}>('/room', {websocket: true}, (socket,request) => {
    if (draining()) return socket.close(1012)
    const self=crypto.randomUUID()
    const r=rooms.get(request.query.room ?? '') ?? lobby
    const {members,voice,chat}=r
    const fallback=animalName(memberNames(r))
    const token=request.query.browser
    const browser=!profileFolder && typeof token==='string' && /^[a-f0-9]{32}$/.test(token) ? token : undefined
    const existing=browser ? [...sessions.values()].find(s=>s.browser===browser)?.profile : undefined
    const localId=browser ? createHash('sha256').update('SofaTV profile:'+browser).digest('hex') : self
    const {key,profile}=existing ? {key:undefined,profile:existing}
      : profiles.connect(request.headers['tailscale-user-login'],localId,fallback)
    const session={self,r,profile,browser,idle:false,library:false}
    sessions.set(socket,session)
    socket.on('pong',()=>waiting.delete(socket))
    if (r!==lobby) {
      members.set(socket,self)
      if (request.query.viewing!=='0') r.watching.add(self)
    }
    socket.on('message', raw => {
      if (draining()) return socket.close(1012)
      let input: unknown
      try { input = JSON.parse(raw.toString()) } catch { return }
      if (!input || typeof input !== 'object' || !('type' in input)) return
      if (input.type === 'name' && 'name' in input && typeof input.name === 'string') {
        const edit='edit' in input ? input.edit : undefined
        if (existing && !edit) return
        const next={...profile}
        if (edit!=='avatar') next.name=input.name.trim().slice(0,24) || fallback
        if (edit!=='name' && 'avatar' in input && isAvatar(input.avatar)) next.avatar=input.avatar
        try {
          profiles.update(key,profile,next,!edit)
        } catch {
          socket.send(JSON.stringify({error:'Не удалось сохранить профиль'}))
          return
        }
        return broadcast()
      }
      if (input.type==='activity' && 'library' in input && typeof input.library==='boolean'
        && 'idle' in input && typeof input.idle==='boolean') {
        session.library=input.library
        session.idle=input.idle
        return broadcast(r)
      }
      if (input.type==='prioritize' && 'id' in input && typeof input.id==='string') {
        prioritize([...library.imports.values()],input.id)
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
      if (input.type==='ambience' && 'item' in input) {
        if (current || r.presenter || !r.watching.has(self)) return
        const next=changeAmbience(r.ambience,input.item)
        if (next===r.ambience) return
        r.ambience=next
        return broadcast(r)
      }
      if (input.type==='viewing' && 'enabled' in input && typeof input.enabled==='boolean') {
        if (input.enabled) r.watching.add(self)
        else stopWatching(r,self)
        return broadcast(r)
      }
      if (input.type==='dismissCall' && 'id' in input) {
        const call=r.invitation
        if (!call || call.id!==input.id || (call.from!==self && call.to!==profile.id)) return
        r.endInvitation()
        return broadcast(r)
      }
      if (input.type==='voice' && 'enabled' in input && typeof input.enabled==='boolean') {
        const deny=(voiceDenied:string)=>socket.send(JSON.stringify({voiceDenied,error:voiceDenied}))
        const call=r.invitation
        const elsewhere=Array.from(members).some(([client,id])=>
          id!==self && voice.has(id) && sessions.get(client)?.profile.id===profile.id)
        if (!input.enabled) r.leaveCall(self)
        else if ('invite' in input) {
          const to=input.invite
          if (call || elsewhere || [...voice].some(id=>id!==self) || typeof to!=='string'
            || to===profile.id || ![...sessions.values()].some(s=>s.r===r && s.profile.id===to))
            return deny('Сейчас не получится позвонить')
          r.invite(self,to,()=>broadcast(r))
        } else if ('accept' in input || call) {
          if (!call || call.to!==profile.id || !('accept' in input) || input.accept!==call.id)
            return deny('Вызов уже недоступен')
          r.endInvitation(true)
          voice.add(self)
        } else if (voice.size<2 && !elsewhere) voice.add(self)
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
        chat.push({id:++sequence,author:self,profileId:profile.id,name:profile.name,avatar:profile.avatar,text})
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
      if (r===lobby) return broadcast()
      members.delete(socket)
      r.leaveCall(self)
      if (r.invitation?.to===profile.id && ![...sessions.values()].some(s=>s.r===r && s.profile.id===profile.id))
        r.endInvitation()
      stopWatching(r,self)
      if (!members.size) chat.length=0
      broadcast()
    })
    broadcast()
  })
  return broadcast
}
