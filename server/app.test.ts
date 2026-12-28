import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { watch } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from './app.ts'
import { Room } from './room/rooms.ts'
import Fastify from 'fastify'
import { openLibrary } from './library/library.ts'
import { registerRemoval } from './library/removal.ts'
import type { Snapshot } from '../shared/playback.ts'

const headers = { host:'localhost', origin:'http://localhost' }

async function setup(t: TestContext, lan?:Parameters<typeof createApp>[1]) {
  const dir = await mkdtemp(join(tmpdir(), 'sofatv-'))
  await writeFile(join(dir,'first.mp4'), '0123456789')
  await writeFile(join(dir,'unfinished.part'), 'hidden')
  const app = createApp(dir,lan,async()=>null)
  await app.ready()
  t.after(async () => {
    for (const socket of app.websocketServer.clients) socket.terminate()
    await app.close()
    await rm(dir, {recursive:true, force:true})
  })

  async function connect(requestHeaders:Record<string,string> = headers, channel='main') {
    let first!: Promise<Snapshot>
    const socket = await app.injectWS(channel ? '/room?room='+channel : '/room', {headers:requestHeaders}, {onInit: ws => {
      first = once(ws,'message').then(([raw]) => JSON.parse(String(raw)))
    }})
    t.after(() => socket.terminate())
    const next = async (): Promise<Snapshot> => JSON.parse(String((await once(socket,'message'))[0]))
    function send(input: object) { socket.send(JSON.stringify(input)) }
    return {snapshot:await first, next, send}
  }
  return {app, dir, connect}
}

test('гостиная меняется у обоих зрителей и сохраняется для нового подключения',async t=>{
  const {connect}=await setup(t)
  const a=await connect()
  const start={lamp:true,garland:'warm',weather:'clear'}
  assert.deepEqual(a.snapshot.ambience,start)
  const b=await connect()
  async function press(sender:typeof a,item:string) {
    const both=Promise.all([a.next(),b.next()])
    sender.send({type:'ambience',item})
    const [left,right]=await both
    assert.deepEqual(left.ambience,right.ambience)
    assert.deepEqual(left.state,a.snapshot.state)
    assert.deepEqual(left.voice,[])
    return left.ambience
  }
  assert.deepEqual(await press(a,'lamp'),{...start,lamp:false})
  assert.equal((await press(b,'garland'))?.garland,'ice')
  assert.equal((await press(a,'window'))?.weather,'rain')
  const late=await connect()
  assert.deepEqual(late.snapshot.ambience,{lamp:false,garland:'ice',weather:'rain'})
  assert.equal((await press(b,'window'))?.weather,'snow')
  assert.equal((await press(a,'garland'))?.garland,'violet')
  await press(b,'window')
  await press(a,'garland')
  assert.deepEqual(await press(b,'lamp'),start)
})

test('гостиная игнорирует неизвестные предметы и действия из медиатеки или во время фильма',async t=>{
  const {connect}=await setup(t)
  const a=await connect(headers,'main&viewing=0')
  assert.ok(a.snapshot.ambience)
  async function after(message:object) {
    const next=a.next()
    a.send(message)
    const result=await next
    assert.deepEqual(result.ambience,a.snapshot.ambience)
    return result
  }
  a.send({type:'ambience',item:'lamp'})
  await after({type:'viewing',enabled:true})
  a.send({type:'ambience',item:'unknown'})
  const id=a.snapshot.movies[0].id
  assert.equal((await after({type:'select',id})).current,id)
  a.send({type:'ambience',item:'window'})
  await after({type:'activity',idle:false,library:false})
})

test('update waits for viewers and calls but accepts the library, then blocks new uploads',async t=>{
  const {app,connect}=await setup(t)
  const viewer=await connect()
  const change=async(type:string,enabled:boolean)=>{
    const snapshot=viewer.next()
    viewer.send({type,enabled})
    await snapshot
  }
  assert.equal(app.prepareUpdate(),false)
  await change('voice',true)
  await change('viewing',false)
  assert.equal(app.prepareUpdate(),false)
  await change('voice',false)
  assert.equal(app.prepareUpdate(),true)
  const upload=await app.inject({method:'PUT',url:'/video',headers:{...headers,'content-type':'video/mp4'},payload:'data'})
  assert.equal(upload.statusCode,503)
})

test('update waits for the entire upload',async t=>{
  const {app,dir}=await setup(t)
  const origin=await app.listen({host:'127.0.0.1',port:0})
  const upload=request(origin+'/video',{method:'PUT',headers:{origin,'content-type':'video/mp4','content-length':'4'}})
  const watcher=watch(dir)
  t.after(()=>{watcher.close();upload.destroy()})
  const response=once(upload,'response')
  const started=once(watcher,'change',{signal:AbortSignal.timeout(5000)})
  upload.write('te')
  await started
  watcher.close()
  const ready=app.prepareUpdate()
  upload.end('st')
  const [reply]=await response
  reply.resume()
  assert.equal(reply.statusCode,201)
  assert.equal(ready,false)
  assert.equal(app.prepareUpdate(),true)
})

test('update waits while qBittorrent is fetching metadata',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sofatv-download-'))
  const app=createApp(dir,undefined,undefined,{api:async method=>method==='info'?[]:undefined})
  t.after(async()=>{await app.close();await rm(dir,{recursive:true,force:true})})
  const response=await app.inject({method:'POST',url:'/video/downloads/state',headers,
    payload:{action:'add',magnet:'magnet:?xt=urn:btih:'+'a'.repeat(40)}})
  assert.equal(response.statusCode,200)
  assert.equal(app.prepareUpdate(),false)
})

test('removal previews the whole selection and rechecks rooms before deleting media and history',async t=>{
  const {connect,dir,app}=await setup(t)
  const a=await connect()
  await mkdir(join(dir,'first.mp4.hls'))
  await writeFile(join(dir,'first.mp4.hls','master.m3u8'),'list')
  await writeFile(join(dir,'first.mp4.hls','v-0.m4s'),'part')
  await writeFile(join(dir,'first.mp4.ru.vtt'),'abc')
  await writeFile(join(dir,'second.mp4'),'12')
  await writeFile(join(dir,'other.mp4'),'keep')
  const refreshed=a.next()
  a.send({type:'refresh'})
  const ids=(await refreshed).movies.filter(m=>m.title!=='other').map(m=>m.id)
  const request=(method:'POST'|'DELETE',payload:object)=>app.inject({method,url:'/video/removal',headers,payload})
  assert.equal((await request('POST',{ids:[...ids,'../other.mp4']})).statusCode,409)
  const preview=await request('POST',{ids})
  assert.equal(preview.statusCode,200)
  const {bytes,version}=preview.json()
  assert.equal(bytes,23)
  assert.equal((await request('DELETE',{ids,version:'old'})).statusCode,409)
  const playing=a.next()
  a.send({type:'select',id:ids[1]})
  assert.equal((await playing).current,ids[1])
  const seek=a.next()
  a.send({type:'seek',id:ids[1],position:42})
  await seek
  assert.equal((await request('DELETE',{ids,version})).statusCode,409)
  assert.equal(await readFile(join(dir,'first.mp4'),'utf8'),'0123456789')
  const closed=a.next()
  a.send({type:'select',id:null})
  await closed
  const updated=a.next()
  assert.equal((await request('DELETE',{ids,version})).statusCode,200)
  assert.deepEqual((await updated).movies.map(m=>m.title),['other'])
  for (const name of ['first.mp4','second.mp4','first.mp4.ru.vtt','first.mp4.hls'])
    await assert.rejects(readFile(join(dir,name)),{code:'ENOENT'})
  assert.deepEqual(JSON.parse(await readFile(join(dir,'.sofatv-history.json'),'utf8')),[])
})

test('only failed MKV imports can be removed and retry protects the source',async t=>{
  const {dir}=await setup(t)
  const file=join(dir,'episode.mkv')
  await writeFile(file,'original')
  const library=openLibrary(dir,new Map())
  const job=library.imports.get('episode.mkv')!
  const app=Fastify()
  t.after(()=>app.close())
  registerRemoval(app,library,()=>{})
  const request=(version?:string)=>app.inject({method:version?'DELETE':'POST',url:'/video/removal',payload:{ids:[job.id],version}})
  assert.equal((await request()).statusCode,409)
  job.problem='Ошибка'
  const preview=await request()
  assert.equal(preview.statusCode,200)
  const {bytes,version}=preview.json()
  assert.equal(bytes,8)
  job.problem=undefined
  assert.equal((await request(version)).statusCode,409)
  assert.equal(await readFile(file,'utf8'),'original')
  job.problem='Ошибка'
  assert.equal((await request(version)).statusCode,200)
  await assert.rejects(readFile(file),{code:'ENOENT'})
  assert.equal(library.imports.size,0)
  assert.equal(await readFile(join(dir,'first.mp4'),'utf8'),'0123456789')
})

test('a foreign file added to HLS after preview protects the entire selection',async t=>{
  const {connect,dir,app}=await setup(t)
  const a=await connect()
  const hls=join(dir,'second.mp4.hls')
  await mkdir(hls)
  await writeFile(join(hls,'master.m3u8'),'list')
  await writeFile(join(dir,'second.mp4'),'12')
  const refreshed=a.next()
  a.send({type:'refresh'})
  const ids=(await refreshed).movies.map(m=>m.id)
  const url='/video/removal'
  const preview=await app.inject({method:'POST',url,headers,payload:{ids}})
  assert.equal(preview.statusCode,200)
  await writeFile(join(hls,'notes.txt'),'keep')
  const result=await app.inject({method:'DELETE',url,headers,payload:{ids,version:preview.json().version}})
  assert.equal(result.statusCode,409)
  assert.equal(await readFile(join(hls,'notes.txt'),'utf8'),'keep')
  assert.equal(await readFile(join(dir,'first.mp4'),'utf8'),'0123456789')
  assert.equal(await readFile(join(dir,'second.mp4'),'utf8'),'12')
})

test('lobby imports nested MP4 and lists unprepared MKV without serving it',async t=>{
  const {connect,dir,app}=await setup(t)
  const a=await connect(headers,'')
  await mkdir(join(dir,'Season'))
  await writeFile(join(dir,'Season','Night.S01E01.mp4'),'playable')
  await writeFile(join(dir,'Season','Night.S01E02.mkv'),'original')
  await mkdir(join(dir,'hidden.mp4.hls'))
  await writeFile(join(dir,'hidden.mp4.hls','v-init.mp4'),'fragment')
  const next=a.next()
  a.send({type:'refresh'})
  const state=await next
  assert.equal(state.movies.length,3)
  const ready=state.movies.find(m=>m.title==='Night.S01E01')!
  const pending=state.movies.find(m=>m.pending)!
  assert.equal((await app.inject({url:'/video/'+ready.id,headers})).body,'playable')
  assert.equal((await app.inject({url:'/video/'+pending.id,headers})).statusCode,404)
  const b=await connect()
  b.send({type:'select',id:pending.id})
  const check=b.next()
  b.send({type:'refresh'})
  assert.equal((await check).current,null)
  const disk=(await app.inject({url:'/video/storage',headers})).json()
  assert.ok(disk.total>0 && disk.free>=0 && disk.free<=disk.total)
})

test('room picker detects a change before replacing playback',async t=>{
  const {connect}=await setup(t)
  const b=await connect()
  const id=b.snapshot.movies[0].id
  const chosen=b.next()
  b.send({type:'select',id,expected:null})
  await chosen
  const lobby=await connect(headers,'')
  assert.equal(lobby.snapshot.rooms[0].current,id)
  const conflict=b.next()
  b.send({type:'select',id:null,expected:null})
  assert.ok('error' in await conflict)
  const staleLink=b.next()
  b.send({type:'open',url:'https://rutube.ru/video/'+'a'.repeat(32)+'/',expected:null})
  assert.ok('error' in await staleLink)
  assert.equal((await connect()).snapshot.current,id)
})

test('prepared video exposes only its own HLS playlists and fragments',async t=>{
  const {connect,dir,app}=await setup(t)
  const a=await connect()
  const movie=a.snapshot.movies[0]
  assert.ok(!movie.stream)
  const folder=join(dir,'first.mp4.hls')
  await mkdir(folder)
  for (const name of ['master.m3u8','a0.m3u8','v-init.mp4','a0-1.m4s','private.txt'])
    await writeFile(join(folder,name),'sample')
  const refreshed=a.next()
  a.send({type:'refresh'})
  assert.equal((await refreshed).movies[0].stream,true)
  const base='/video/'+movie.id+'/stream/'
  for (const name of ['master.m3u8','a0.m3u8','v-init.mp4','a0-1.m4s']) {
    const r=await app.inject({url:base+name,headers})
    assert.equal(r.body,'sample')
  }
  for (const name of ['private.txt','%2e%2e%2ffirst.mp4','v-9.m4s'])
    assert.equal((await app.inject({url:base+name,headers})).statusCode,404)
})

test('MP4 subtitles are discovered on refresh and served only for the matching film',async t=>{
  const {connect,dir,app}=await setup(t)
  const a=await connect()
  const movie=a.snapshot.movies[0]
  assert.equal(movie.subtitles,undefined)
  const vtt='WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello\n'
  for (const file of ['first.mp4.ru.forced.vtt','first.mp4.en.vtt','another.mp4.ru.vtt'])
    await writeFile(join(dir,file),vtt)
  const refreshed=a.next()
  a.send({type:'refresh'})
  const updated=(await refreshed).movies
  assert.equal(updated.length,1)
  assert.deepEqual(updated[0].subtitles,['ru.forced','en'])
  const url='/video/'+movie.id+'/subtitles/'
  const subtitle=await app.inject({url:url+'en',headers})
  assert.equal(subtitle.statusCode,200)
  assert.match(String(subtitle.headers['content-type']),/^text\/vtt/)
  assert.equal(subtitle.body,vtt)
  for (const key of ['ru','constructor','%2e%2e%2fother'])
    assert.equal((await app.inject({url:url+key,headers})).statusCode,404)
  await rm(join(dir,'first.mp4.en.vtt'))
  const after=a.next()
  a.send({type:'refresh'})
  assert.deepEqual((await after).movies[0].subtitles,['ru.forced'])
  assert.equal((await app.inject({url:url+'en',headers})).statusCode,404)
})

test('lobby creates persistent rooms with separate playback, chat and calls',{timeout:5000},async t=>{
  const {connect,dir}=await setup(t)
  const lobby=await connect(headers,'')
  assert.equal(lobby.snapshot.roomId,null)
  assert.equal(lobby.snapshot.rooms[0].count,0)
  const created=lobby.next()
  lobby.send({type:'create',name:'  Вечер  '})
  const id=(await created).rooms.find(r=>r.name==='Вечер')!.id
  const a=await connect()
  const b=await connect(headers,id)
  assert.equal(b.snapshot.roomId,id)
  assert.equal(b.snapshot.viewers,1)
  const film=a.snapshot.movies[0].id
  a.send({type:'select',id:film})
  a.send({type:'chat',text:'Только здесь'})
  a.send({type:'voice',enabled:true})
  const ready=a.next()
  a.send({type:'refresh'})
  await ready
  const other=(await connect(headers,id)).snapshot
  assert.ok(other.members.includes(b.snapshot.self))
  assert.equal(other.current,null)
  assert.deepEqual(other.chat,[])
  assert.deepEqual(other.voice,[])
  const same=(await connect()).snapshot
  assert.equal(same.current,film)
  assert.equal(same.chat[0].text,'Только здесь')
  assert.deepEqual(same.voice,[a.snapshot.self])
  const restarted=createApp(dir)
  await restarted.ready()
  t.after(async()=>{for(const socket of restarted.websocketServer.clients) socket.terminate()
    await restarted.close()})
  const first=new Promise<Snapshot>((resolve,reject)=>{
    restarted.injectWS('/room',{headers},{onInit:ws=>ws.once('message',raw=>resolve(JSON.parse(String(raw))))}).catch(reject)
  })
  assert.ok((await first).rooms.some(r=>r.id===id && r.name==='Вечер' && r.count===0))
})

test('LAN requires the invitation for media and room, checks host and origin',async t=>{
  const host='192.168.1.5:3210'
  const {app,connect}=await setup(t,{host,token:'example'})
  const base={host,origin:'http://'+host}
  const join=await app.inject({url:'/join/example',headers:base})
  assert.equal(join.statusCode,302)
  const auth={...base,cookie:join.headers['set-cookie']!.toString().split(';')[0]}
  for (const url of ['/','/video/abc','/join/wrong']) {
    assert.equal((await app.inject({url,headers:base})).statusCode,403)
  }
  await assert.rejects(connect(base))
  await assert.rejects(connect({...auth,origin:'http://unknown'}))
  assert.equal((await app.inject({url:'/',headers:{...auth,host:'localhost'}})).statusCode,403)
  const a=await connect(auth)
  const video=await app.inject({url:'/video/'+a.snapshot.movies[0].id,headers:auth})
  assert.equal(video.body,'0123456789')
})

test('Serve uses a verified user instead of a room cookie for HTTP and WebSocket',async t=>{
  const host='sofa.example.ts.net'
  const {app,connect}=await setup(t,{host,https:true})
  const base={host,origin:'https://'+host}
  const auth={...base,'tailscale-user-login':'guest@example.org'}
  const old=await app.inject({url:'/join/old',headers:auth})
  assert.equal(old.headers.location,'/')
  assert.equal(old.headers['set-cookie'],undefined)
  await assert.rejects(connect({...auth,origin:'http://'+host}))
  await assert.rejects(connect({...auth,origin:'https://other.example.ts.net'}))
  await assert.rejects(connect(base))
  const a=await connect(auth)
  assert.equal(a.snapshot.viewers,1)
  const url='/video/'+a.snapshot.movies[0].id
  assert.equal((await app.inject({url,headers:auth})).statusCode,200)
  for (const path of ['/',url,'/join/old']) {
    assert.equal((await app.inject({url:path,headers:{...base,cookie:'sofaTV=old'}})).statusCode,403)
  }
})

test('presence groups Serve profiles, syncs edits and goes offline on last close',{timeout:4000},async t=>{
  const host='sofa.example.ts.net'
  const {connect,dir,app}=await setup(t,{host,https:true})
  const auth=(id:string)=>({host,origin:'https://'+host,'tailscale-user-login':id+'@example.org'})
  const a=await connect(auth('first'))
  const change=async (input:object)=>{
    const reply=a.next()
    a.send(input)
    return await reply
  }
  const initial=await change({type:'name',name:'Соня',avatar:4})
  assert.equal(initial.presence?.length,1)
  const b=await connect(auth('first'))
  assert.deepEqual(b.snapshot.names,['Соня','Соня'])
  const stale=a.next()
  b.send({type:'name',name:'Старое',avatar:0})
  assert.deepEqual((await stale).avatars,[4,4])
  const c=await connect(auth('second'))
  assert.equal(c.snapshot.presence?.length,2)
  assert.equal(JSON.stringify(c.snapshot).includes('@example.org'),false)
  const edited=await change({type:'name',name:'Лиса',edit:'name',avatar:1})
  assert.deepEqual(edited.names.slice(0,2),['Лиса','Лиса'])
  assert.deepEqual(edited.avatars?.slice(0,2),[4,4])
  const [firstWindow,secondWindow]=app.websocketServer.clients
  const one=c.next()
  secondWindow.terminate()
  assert.equal((await one).presence?.find(p=>p.name==='Лиса')?.status,'room')
  const last=c.next()
  firstWindow.terminate()
  assert.equal((await last).presence?.find(p=>p.name==='Лиса')?.status,'offline')
  const restarted=createApp(dir,{host,https:true},async()=>null)
  await restarted.ready()
  t.after(async()=>{
    for (const socket of restarted.websocketServer.clients) socket.terminate()
    await restarted.close()
  })
  let first!:Promise<Snapshot>
  const ws=await restarted.injectWS('/room?room=main',{headers:auth('first')},{onInit:socket=>{
    first=once(socket,'message').then(([raw])=>JSON.parse(String(raw)))
  }})
  ws.terminate()
  assert.deepEqual((await first).names,['Лиса'])
  assert.deepEqual((await first).avatars,[4])
})

test('presence distinguishes three accounts with the same name and merges active windows',{timeout:4000},async t=>{
  const host='sofa.example.ts.net'
  const {connect}=await setup(t,{host,https:true})
  async function open(id:string) {
    const user=await connect({host,origin:'https://'+host,'tailscale-user-login':id+'@example.org'})
    const next=user.next()
    user.send({type:'name',name:'Кот',avatar:0})
    await next
    return user
  }
  const first=await open('one')
  const second=await open('one')
  await open('two')
  const third=await open('three')
  const edit=third.next()
  second.send({type:'name',edit:'avatar',name:'Другое',avatar:7})
  const state=await edit
  assert.deepEqual(state.presence?.map(p=>p.name),['Кот','Кот','Кот'])
  assert.deepEqual(state.avatars,[7,7,0,0])
  const idle=third.next()
  first.send({type:'activity',idle:true,library:false})
  assert.equal((await idle).presence?.find(p=>p.id===first.snapshot.profileId)?.status,'room')
  const both=third.next()
  second.send({type:'activity',idle:true,library:false})
  assert.equal((await both).presence?.find(p=>p.id===first.snapshot.profileId)?.status,'away')
  const joined=third.next()
  second.send({type:'voice',enabled:true})
  const callers=(await joined).presence?.filter(p=>p.callId)
  assert.deepEqual(callers?.map(p=>p.callId),[second.snapshot.self])
  assert.equal(callers?.[0].id,first.snapshot.profileId)
  const duplicate=third.next()
  first.send({type:'voice',enabled:true})
  assert.deepEqual((await duplicate).voice,[second.snapshot.self])
})

test('one local profile cannot take both call slots and can switch tabs after leaving',{timeout:4000},async t=>{
  const {connect}=await setup(t)
  const tab=()=>connect(headers,'main&browser='+'a'.repeat(32))
  const first=await tab(), second=await tab()
  const guest=await connect(headers,'main&browser='+'b'.repeat(32))
  async function voice(client:typeof first,enabled=true) {
    const reply=guest.next()
    client.send({type:'voice',enabled})
    return (await reply).voice
  }
  const a=first.snapshot.self,b=second.snapshot.self,c=guest.snapshot.self
  assert.deepEqual(await voice(first),[a])
  assert.deepEqual(await voice(second),[a])
  assert.deepEqual(await voice(guest),[a,c])
  assert.deepEqual(await voice(first,false),[c])
  assert.deepEqual(await voice(second),[c,b])
})

test('local browser tabs share one presence while independent browsers can use the same name',{timeout:4000},async t=>{
  const {connect,app}=await setup(t)
  const tab=()=>connect(headers,'main&viewing=0&browser='+'a'.repeat(32))
  const a=await tab()
  const named=a.next()
  a.send({type:'name',name:'Кот',avatar:4})
  await named
  const b=await tab()
  assert.notEqual(a.snapshot.self,b.snapshot.self)
  assert.equal(b.snapshot.presence?.length,1)
  assert.equal(b.snapshot.profileId,a.snapshot.profileId)
  assert.equal(b.snapshot.remoteProfile,false)
  assert.deepEqual(b.snapshot.names,['Кот','Кот'])
  const library=a.next()
  a.send({type:'activity',library:true,idle:false})
  await library
  const watching=a.next()
  b.send({type:'viewing',enabled:true})
  const inside=(await watching).presence
  assert.equal(inside?.length,1)
  assert.equal(inside?.[0].status,'room')
  assert.equal(inside?.[0].inRoom,true)
  const closed=a.next()
  const [,secondTab]=app.websocketServer.clients
  secondTab.terminate()
  const outside=(await closed).presence?.[0]
  assert.equal(outside?.status,'library')
  assert.ok(!outside?.inRoom)
  const c=await connect(headers,'main&browser='+'b'.repeat(32))
  const both=c.next()
  c.send({type:'name',name:'Кот',avatar:4})
  assert.deepEqual((await both).presence?.map(p=>p.name),['Кот','Кот'])
})

test('личное имя можно привязать к профилю после переподключения и к автору в чате',async t=>{
  const {connect,app}=await setup(t)
  const browser='d'.repeat(32)
  const open=()=>connect(headers,'main&browser='+browser)
  const a=await open()
  const b=await connect()
  const closed=b.next()
  const [first]=app.websocketServer.clients
  first.terminate()
  await closed
  const again=await open()
  assert.notEqual(again.snapshot.self,a.snapshot.self)
  assert.equal(again.snapshot.profileId,a.snapshot.profileId)
  assert.ok(!JSON.stringify(again.snapshot).includes(browser))
  const message=b.next()
  again.send({type:'chat',text:'Привет',profileId:b.snapshot.profileId})
  const line=(await message).chat[0]
  assert.equal(line.author,again.snapshot.self)
  assert.equal(line.profileId,a.snapshot.profileId)
})

test('presence keeps legacy local windows separate and derives activity from the room',{timeout:4000},async t=>{
  const {connect}=await setup(t)
  const spoof={...headers,'tailscale-user-login':'same@example.org'}
  const a=await connect(spoof), b=await connect(spoof)
  assert.equal(b.snapshot.presence?.length,2)
  async function status(input:object) {
    const next=b.next()
    a.send(input)
    return (await next).presence?.find(p=>p.id===a.snapshot.self)?.status
  }
  assert.equal(await status({type:'viewing',enabled:false}),'online')
  assert.equal(await status({type:'activity',library:true,idle:false}),'library')
  assert.equal(await status({type:'activity',library:true,idle:true}),'away')
  const id=a.snapshot.movies[0].id
  await status({type:'viewing',enabled:true})
  await status({type:'select',id})
  assert.equal(await status({type:'play',id}),'watching')
  assert.equal(await status({type:'voice',enabled:true}),'call')
  const inCall=b.next()
  a.send({type:'activity',idle:true,library:false})
  assert.equal((await inCall).presence?.find(p=>p.id===a.snapshot.self)?.watching,true)
  assert.equal(await status({type:'screen',enabled:true}),'sharing')
  assert.equal(await status({type:'voice',enabled:false}),'away')
})

test('direct calls reserve a place until the target explicitly answers',{timeout:4000},async t=>{
  const {connect}=await setup(t)
  const a=await connect(), b=await connect(), c=await connect()
  const snapshots=Promise.all([a.next(),b.next(),c.next()])
  a.send({type:'voice',enabled:true,invite:b.snapshot.profileId})
  const [outgoing,incoming,bystander]=await snapshots
  assert.ok(incoming.invitation)
  const {id}=incoming.invitation
  assert.deepEqual(outgoing.invitation,incoming.invitation)
  assert.equal(incoming.invitation.to,b.snapshot.profileId)
  assert.equal(incoming.invitation.from,a.snapshot.self)
  assert.deepEqual(incoming.voice,[a.snapshot.self])
  assert.ok(!bystander.invitation)
  for (const [client,accept] of [[c,id],[b,undefined],[b,'stale']] as const) {
    const denied=client.next()
    client.send({type:'voice',enabled:true,accept})
    assert.ok('voiceDenied' in await denied)
  }
  const joined=a.next()
  b.send({type:'voice',enabled:true,accept:id})
  const call=await joined
  assert.equal(call.invitation,null)
  assert.deepEqual(call.voice,[a.snapshot.self,b.snapshot.self])
})

test('decline releases temporary voice, cancellation preserves a previous voice session',{timeout:4000},async t=>{
  const {connect}=await setup(t)
  const a=await connect(), b=await connect()
  async function change(client:typeof a,input:object) {
    const result=a.next()
    client.send(input)
    return await result
  }
  const invite={type:'voice',enabled:true,invite:b.snapshot.profileId}
  const first=(await change(a,invite)).invitation!
  const declined=await change(b,{type:'dismissCall',id:first.id})
  assert.equal(declined.invitation,null)
  assert.deepEqual(declined.voice,[])
  await change(a,{type:'voice',enabled:true})
  const second=(await change(a,invite)).invitation!
  assert.notEqual(first.id,second.id)
  const cancelled=await change(a,{type:'dismissCall',id:second.id})
  assert.deepEqual(cancelled.voice,[a.snapshot.self])
  assert.equal(cancelled.invitation,null)
})

test('unanswered invitation times out after 30 seconds and accepted calls stay connected',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const room=new Room('main','Общая')
  let expired=0
  room.invite('a','b',()=>expired++)
  t.mock.timers.tick(29999)
  assert.ok(room.invitation)
  t.mock.timers.tick(1)
  assert.equal(expired,1)
  assert.equal(room.voice.size,0)
  assert.equal(room.invitation,null)
  room.invite('a','b',()=>expired++)
  room.endInvitation(true)
  t.mock.timers.tick(30000)
  assert.equal(expired,1)
  assert.ok(room.voice.has('a'))
})

test('closing one target tab keeps ringing until the last tab disconnects',{timeout:4000},async t=>{
  const {connect,app}=await setup(t)
  const a=await connect()
  const target=()=>connect(headers,'main&viewing=0&browser='+'b'.repeat(32))
  const b=await target()
  await target()
  const snapshot=a.next()
  a.send({type:'voice',enabled:true,invite:b.snapshot.profileId})
  const id=(await snapshot).invitation!.id
  const [,first,last]=app.websocketServer.clients
  const remaining=a.next()
  first.terminate()
  assert.equal((await remaining).invitation?.id,id)
  const closed=a.next()
  last.terminate()
  const result=await closed
  assert.equal(result.invitation,null)
  assert.deepEqual(result.voice,[])
})

test('room presence follows the open page independently of the call and movie',{timeout:4000},async t=>{
  const {connect}=await setup(t)
  const a=await connect(), b=await connect()
  async function change(input:object) {
    const next=b.next()
    a.send(input)
    return await next
  }
  const person=(state:typeof b.snapshot)=>state.presence?.find(p=>p.id===a.snapshot.profileId)
  const joined=await change({type:'voice',enabled:true})
  assert.equal(person(joined)?.inRoom,true)
  const outside=await change({type:'viewing',enabled:false})
  assert.equal(person(outside)?.status,'call')
  assert.ok(!person(outside)?.inRoom)
  await change({type:'viewing',enabled:true})
  const id=a.snapshot.movies[0].id
  await change({type:'select',id})
  await change({type:'seek',id,position:30})
  await change({type:'chat',text:'Ещё один?'})
  const closed=await change({type:'select',id:null,expected:id})
  assert.equal(closed.current,null)
  assert.equal(closed.movies.find(m=>m.id===id)?.progress?.position,30)
  assert.equal(person(closed)?.inRoom,true)
  assert.equal(person(closed)?.status,'call')
  assert.equal(closed.chat.at(-1)?.text,'Ещё один?')
})

test('equal controls, distinct animal names and chat attribution',{timeout:3000},async t=>{
  const {connect}=await setup(t)
  const a=await connect(), b=await connect()
  assert.equal('host' in b.snapshot,false)
  assert.ok(b.snapshot.names.every(name=>/^[A-Z][a-z]+$/.test(name)))
  assert.equal(new Set(b.snapshot.names).size,2)
  const id=a.snapshot.movies[0].id
  for (const [client,other,cmd] of [
    [b,a,{type:'select',id}],[a,b,{type:'play',id}],[b,a,{type:'pause',id}],
    [a,b,{type:'seek',id,position:30}],[b,a,{type:'chat',text:'Привет',name:'fake'}],
    [a,b,{type:'select',id:null}]
  ] as const) {
    const replies=Promise.all([client.next(),other.next()])
    client.send(cmd)
    const [left,right]=await replies
    assert.deepEqual(left.state,right.state)
    if(cmd.type==='select') assert.equal(right.current,cmd.id)
    if(cmd.type==='chat') assert.equal(right.chat[0].name,b.snapshot.names[1])
    if(cmd.type==='seek') assert.equal(right.state.position,30)
    if(cmd.type==='play' || cmd.type==='pause') assert.equal(right.state.playing,cmd.type==='play')
  }
})

test('browsing keeps the call but only active players buffer and keep playback running',{timeout:3000},async t=>{
  const {connect}=await setup(t)
  const a=await connect(), b=await connect()
  const id=a.snapshot.movies[0].id
  async function change(client:typeof a,msg:object) {
    const replies=Promise.all([a.next(),b.next()])
    client.send(msg)
    return (await replies)[1]
  }
  await change(a,{type:'select',id})
  await change(a,{type:'voice',enabled:true})
  await change(b,{type:'voice',enabled:true})
  await change(b,{type:'viewing',enabled:false})
  const {preparing}=await change(a,{type:'prepare',id})
  const started=await change(a,{type:'ready',id,token:preparing})
  assert.equal(started.state.playing,true)
  const paused=await change(a,{type:'viewing',enabled:false})
  assert.equal(paused.state.playing,false)
  assert.equal(paused.voice.length,2)
  assert.equal(paused.current,id)
})

test('a catalog connection does not hold up the player or prevent pause on disconnect',{timeout:3000},async t=>{
  const {connect,app}=await setup(t)
  const catalog=await connect(headers,'main&viewing=0')
  const joined=catalog.next()
  const player=await connect()
  assert.equal((await joined).viewers,2)
  const id=player.snapshot.movies[0].id
  async function change(msg:object) {
    const reply=catalog.next()
    player.send(msg)
    return await reply
  }
  await change({type:'select',id})
  const {preparing}=await change({type:'prepare',id})
  assert.equal((await change({type:'ready',id,token:preparing})).state.playing,true)
  const paused=catalog.next()
  const [,playerSocket]=app.websocketServer.clients
  playerSocket.terminate()
  assert.equal((await paused).state.playing,false)
})

test('MP4 starts once both players are ready and ignores stale acknowledgements',{timeout:3000},async t=>{
  const {connect}=await setup(t)
  const a=await connect(), b=await connect()
  const id=a.snapshot.movies[0].id
  async function change(client:typeof a,msg:object) {
    const replies=Promise.all([a.next(),b.next()])
    client.send(msg)
    return (await replies)[1]
  }
  await change(a,{type:'select',id})
  const first=await change(b,{type:'prepare',id})
  assert.ok(first.preparing)
  assert.equal(first.state.playing,false)
  assert.equal((await change(a,{type:'pause',id})).preparing,null)
  const second=await change(a,{type:'prepare',id})
  b.send({type:'ready',id,token:first.preparing})
  a.send({type:'ready',id,token:second.preparing})
  assert.equal((await change(a,{type:'refresh'})).state.playing,false)
  const started=await change(b,{type:'ready',id,token:second.preparing})
  assert.equal(started.preparing,null)
  assert.equal(started.state.playing,true)
})

test('voice is opt-in for two peers and signaling stays between them',{timeout:4000},async t=>{
  const {connect}=await setup(t)
  const a=await connect(), b=await connect(), c=await connect()
  assert.deepEqual(c.snapshot.voice,[])
  const change=async(client:typeof a,enabled:boolean)=>{
    const reply=client.next()
    client.send({type:'voice',enabled})
    return reply
  }
  await change(a,true)
  const joined=await change(b,true)
  assert.deepEqual(joined.voice,[a.snapshot.self,b.snapshot.self])
  const denied=await change(c,true)
  assert.deepEqual(denied.voice,joined.voice)
  const offer={type:'signal',target:b.snapshot.self,data:{type:'offer',sdp:'sample'}}
  c.send(offer)
  const reply= b.next() as Promise<unknown>
  a.send(offer)
  assert.deepEqual(await reply,{type:'signal',from:a.snapshot.self,data:offer.data})
  assert.deepEqual((await change(c,false)).voice,joined.voice)
  assert.deepEqual((await change(a,false)).voice,[b.snapshot.self])
  assert.deepEqual((await change(c,true)).voice,[b.snapshot.self,c.snapshot.self])
})

test('competing screen requests in an empty room leave one host until explicit stop',{timeout:3000},async t=>{
  const {connect}=await setup(t)
  const a=await connect()
  const b=await connect()
  for (const client of [a,b]) {
    const reply=client.next()
    client.send({type:'voice',enabled:true})
    await reply
  }
  const first=a.next()
  a.send({type:'screen',enabled:true})
  b.send({type:'screen',enabled:true})
  const winner=(await first).presenter
  assert.ok(winner===a.snapshot.self || winner===b.snapshot.self)
  const [host,viewer]=winner===a.snapshot.self?[a,b]:[b,a]
  const observer=await connect()
  assert.equal(observer.snapshot.presenter,winner)
  assert.equal(observer.snapshot.current,null)
  const left=observer.next()
  viewer.send({type:'voice',enabled:false})
  assert.equal((await left).presenter,winner)
  const ended=observer.next()
  host.send({type:'screen',enabled:false})
  assert.equal((await ended).presenter,null)
})

test('screen belongs to one caller, freezes playback and ends on disconnect',{timeout:3000},async t=>{
  const {connect,app}=await setup(t)
  const a=await connect()
  const id=a.snapshot.movies[0].id
  async function change(client:typeof a,input:object) {
    const reply=client.next()
    client.send(input)
    return reply
  }
  const start={type:'screen',enabled:true}
  const join={type:'voice',enabled:true}
  assert.equal((await change(a,start)).presenter,null)
  await change(a,join)
  await change(a,{type:'select',id})
  await change(a,{type:'seek',id,position:42})
  assert.ok((await change(a,{type:'prepare',id})).preparing)
  const showing=await change(a,start)
  assert.equal(showing.presenter,a.snapshot.self)
  assert.equal(showing.preparing,null)
  const b=await connect()
  assert.equal(b.snapshot.presenter,a.snapshot.self)
  await change(b,join)
  assert.equal((await change(b,start)).presenter,a.snapshot.self)
  b.send({type:'select',id:null})
  b.send({type:'seek',id,position:1})
  b.send({type:'play',id})
  const still=await change(b,{type:'screen',enabled:false})
  assert.equal(still.presenter,a.snapshot.self)
  assert.equal(still.current,id)
  assert.equal(still.state.position,42)
  assert.equal(still.state.playing,false)
  const ended=b.next()
  const [host]=app.websocketServer.clients
  host.terminate()
  assert.equal((await ended).presenter,null)
  await change(b,{type:'play',id})
  assert.equal((await change(b,start)).state.playing,false)
  assert.equal((await change(b,{type:'voice',enabled:false})).presenter,null)
})

test('one person can join, stay after a disconnect and leave independently',{timeout:3000},async t=>{
  const {connect,app}=await setup(t)
  const a=await connect()
  assert.deepEqual(a.snapshot.voice,[])
  const solo=a.next()
  a.send({type:'voice',enabled:true})
  assert.deepEqual((await solo).voice,[a.snapshot.self])
  const b=await connect()
  assert.deepEqual(b.snapshot.voice,[a.snapshot.self])
  const pair=a.next()
  b.send({type:'voice',enabled:true})
  assert.equal((await pair).voice.length,2)
  const left=a.next()
  const [,socket]=app.websocketServer.clients
  socket.terminate()
  assert.deepEqual((await left).voice,[a.snapshot.self])
  const empty=a.next()
  a.send({type:'voice',enabled:false})
  assert.deepEqual((await empty).voice,[])
})

test('avatar is shared with the room and chat, invalid choices are ignored',async t=>{
  const {connect}=await setup(t)
  const a=await connect()
  const b=await connect()
  async function change(input:object) {
    const reply=b.next()
    a.send(input)
    return await reply
  }
  const state=await change({type:'name',name:'Alex',avatar:7})
  assert.equal(state.avatars?.[0],7)
  for (const avatar of [8,-1,1.5,'1',null]) {
    assert.equal((await change({type:'name',name:'Alex',avatar})).avatars?.[0],7)
  }
  const chat=await change({type:'chat',text:'Hi',avatar:0})
  assert.equal(chat.chat[0].avatar,7)
  assert.equal((await change({type:'name',name:'Alex',avatar:0})).avatars?.[0],0)
})

test('room reports server time and names of connected viewers',async t=>{
  const {connect}=await setup(t)
  const a=await connect()
  assert.ok(Number.isFinite(a.snapshot.serverNow))
  const b=await connect()
  const reply=b.next()
  a.send({type:'name',name:'  Ринат  '})
  assert.deepEqual((await reply).names,['Ринат',b.snapshot.names[1]])
})

test('existing RUTUBE history gets title and poster without reopening the movie',{timeout:3000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sofatv-'))
  const id='rutube:'+'b'.repeat(32)
  await writeFile(join(dir,'.sofatv-history.json'),JSON.stringify([[id,{title:'RUTUBE · bbbbbbbb',position:10,watchedAt:1}]]))
  const poster='https://pic.rtbcdn.ru/video/cover.jpg'
  const app=createApp(dir,undefined,async()=>({title:'Фильм',poster}))
  await app.ready()
  t.after(async()=>{for(const socket of app.websocketServer.clients) socket.terminate()
    await app.close();await rm(dir,{recursive:true,force:true})})
  const result=new Promise<Snapshot>((resolve,reject)=>{
    app.injectWS('/room',{headers},{onInit:ws=>ws.on('message',raw=>{
      const snap=JSON.parse(String(raw))
      if(snap.movies[0]?.poster) resolve(snap)
    })}).catch(reject)
  })
  const movie=(await result).movies[0]
  assert.equal(movie.title,'Фильм')
  assert.equal(movie.poster,poster)
  assert.equal(movie.progress?.position,10)
})

test('RUTUBE opens for both, survives refresh and is saved only by request', {timeout:3000}, async t => {
  const {connect,dir} = await setup(t)
  const a = await connect()
  const b = await connect()
  const change = async (input:object) => {
    const reply = b.next()
    a.send(input)
    return reply
  }
  const link='https://rutube.ru/video/'+'a'.repeat(32)+'/?r=1'
  a.send({type:'open',url:'https://example.com/'})
  const opened = await change({type:'open',url:link})
  const id = opened.current
  assert.equal(id,'rutube:'+'a'.repeat(32))
  assert.equal(opened.movies.find(m=>m.id===id)?.saved,false)
  const named = await change({type:'title',id,title:'Моя запись'})
  assert.equal(named.movies.find(m=>m.id===id)?.title,'Моя запись')
  assert.equal((await change({type:'refresh'})).current,id)
  await change({type:'seek',id,position:17})
  const closed = await change({type:'select',id:null})
  assert.equal(closed.movies.find(m=>m.id===id)?.progress?.position,17)
  await change({type:'open',url:link})
  await change({type:'save',id})
  const saved = await change({type:'save',id})
  assert.equal(saved.movies.filter(m=>m.saved).length,1)
  assert.equal(saved.movies.find(m=>m.id===id)?.title,'Моя запись')
  assert.equal((await readFile(join(dir,'.sofatv-links.json'),'utf8')).includes(id),true)
})

test('library starts without selection, supports refresh and byte ranges', async t => {
  const {app, dir, connect} = await setup(t)
  const a = await connect()
  assert.equal(a.snapshot.current, null)
  assert.equal(a.snapshot.movies[0].bytes,10)
  assert.deepEqual(a.snapshot.movies.map(m => m.title), ['first'])
  const url = '/video/' + a.snapshot.movies[0].id
  const response = await app.inject({url, headers:{range:'bytes=2-5'}})
  assert.equal(response.statusCode, 206)
  assert.equal(response.body, '2345')
  assert.equal((await app.inject('/video/unknown')).statusCode,404)
  await writeFile(join(dir,'next.MP4'), 'next')
  const refresh = a.next()
  a.send({type:'refresh'})
  assert.equal((await refresh).movies.length,2)
})

test('import from the client preserves the MKV episode number without starting playback',async t=>{
  const {app,connect}=await setup(t)
  const a=await connect(headers,'')
  const next=a.next()
  const response=await app.inject({method:'PUT',url:'/video',payload:Buffer.from('test'),
    headers:{...headers,'content-type':'video/x-matroska','x-file-name':'Night.S02E01.mkv'}})
  assert.equal(response.statusCode,201)
  const added=(await next).movies.find(m=>m.id===response.json().id)
  assert.equal(added?.title,'Night.S02E01')
  assert.equal(added?.pending,true)
})

test('upload keeps both files and rejects foreign origin', async t => {
  const {app,connect} = await setup(t)
  const a = await connect()
  const upload = {method:'PUT' as const, url:'/video', payload:Buffer.from('test'),
    headers:{...headers,'content-type':'video/mp4','x-file-name':encodeURIComponent('Море.mp4')}}
  assert.equal((await app.inject({...upload,headers:{...upload.headers,origin:'https://example.org'}})).statusCode,403)
  const added = a.next()
  const uploaded=await app.inject(upload)
  assert.equal(uploaded.statusCode,201)
  const room = await added
  assert.equal(room.movies.length,2)
  assert.equal(room.current,null)
  const {id}=uploaded.json()
  assert.equal(room.movies.find(m => m.id === id)?.title,'Море')
  assert.deepEqual((await app.inject('/video/' + id)).rawPayload, upload.payload)
  const selected=a.next()
  a.send({type:'select',id})
  assert.equal((await selected).current,id)
  const second = a.next()
  assert.equal((await app.inject(upload)).statusCode,201)
  const latest = await second
  assert.equal(latest.movies.length,3)
  assert.equal(latest.current,id)
})

test('a returning client receives the shared movie and pause position', async t => {
  const {connect} = await setup(t)
  const a = await connect()
  const id = a.snapshot.movies[0].id
  const selected = a.next()
  a.send({type:'select',id})
  await selected
  const seek = a.next()
  a.send({type:'seek',id,position:932})
  await seek
  const {snapshot} = await connect()
  assert.equal(snapshot.current,id)
  assert.equal(snapshot.state.position,932)
  assert.equal(snapshot.state.playing,false)
})

test('closing saves progress for resume after restart, normal select starts at zero', async t => {
  const {dir,connect} = await setup(t)
  const a = await connect()
  const id = a.snapshot.movies[0].id
  for (const command of [{type:'select',id},{type:'seek',id,position:72},{type:'select',id:null}]) {
    const response = a.next()
    a.send(command)
    await response
  }
  const app = createApp(dir)
  await app.ready()
  try {
    let first!: Promise<Snapshot>
    const client = await app.injectWS('/room?room=main',{headers},{onInit:ws => {
      first = once(ws,'message').then(([raw]) => JSON.parse(String(raw)))
    }})
    const snapshot = await first
    const movie = snapshot.movies[0]
    assert.equal(snapshot.current,null)
    assert.equal(movie.progress?.position,72)
    const select = async (resume:boolean) => {
      const reply = once(client,'message')
      client.send(JSON.stringify({type:'select',id:movie.id,resume}))
      return JSON.parse(String((await reply)[0])).state.position
    }
    assert.equal(await select(true),72)
    const reset = once(client,'message')
    client.send(JSON.stringify({type:'select',id:null}))
    await reset
    assert.equal(await select(false),0)
    client.terminate()
  } finally {
    for (const socket of app.websocketServer.clients) socket.terminate()
    await app.close()
  }
})

test('two viewers share playback and selection, closing keeps files', {timeout:4000}, async t => {
  const {connect,dir} = await setup(t)
  const a = await connect()
  await writeFile(join(dir,'second.mp4'),'second')
  const b = await connect()
  const change = async (input:object) => {
    const reply = b.next()
    a.send(input)
    return reply
  }
  const movies = (await change({type:'refresh'})).movies
  const id = movies[0].id
  assert.equal((await change({type:'select',id})).current,id)
  assert.equal((await change({type:'play',id})).state.playing,true)
  assert.equal((await change({type:'pause',id})).state.playing,false)
  assert.equal((await change({type:'seek',id,position:932})).state.position,932)
  const switched = await change({type:'select',id:movies[1].id})
  assert.equal(switched.state.position,0)
  assert.equal(switched.state.playing,false)
  a.send({type:'play',id})
  assert.equal((await change({type:'refresh'})).state.playing,false)
  const closed = await change({type:'select',id:null})
  assert.equal(closed.current,null)
  assert.equal(closed.movies.length,2)
})
