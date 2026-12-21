import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from './app.ts'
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

  async function connect(requestHeaders:Record<string,string> = headers) {
    let first!: Promise<Snapshot>
    const socket = await app.injectWS('/room', {headers:requestHeaders}, {onInit: ws => {
      first = once(ws,'message').then(([raw]) => JSON.parse(String(raw)))
    }})
    t.after(() => socket.terminate())
    const next = async (): Promise<Snapshot> => JSON.parse(String((await once(socket,'message'))[0]))
    function send(input: object) { socket.send(JSON.stringify(input)) }
    return {snapshot:await first, next, send}
  }
  return {app, dir, connect}
}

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

test('room reports server time and names of connected viewers',async t=>{
  const {connect}=await setup(t)
  const a=await connect()
  assert.ok(Number.isFinite(a.snapshot.serverNow))
  const b=await connect()
  const reply=b.next()
  a.send({type:'name',name:'  Ринат  '})
  assert.deepEqual((await reply).names,['Ринат','Гость'])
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

test('upload keeps both files and rejects foreign origin', async t => {
  const {app,connect} = await setup(t)
  const a = await connect()
  const upload = {method:'PUT' as const, url:'/video', payload:Buffer.from('test'),
    headers:{...headers,'content-type':'video/mp4','x-file-name':encodeURIComponent('Море.mp4')}}
  assert.equal((await app.inject({...upload,headers:{...upload.headers,origin:'https://example.org'}})).statusCode,403)
  const added = a.next()
  assert.equal((await app.inject(upload)).statusCode,201)
  const room = await added
  assert.equal(room.movies.length,2)
  assert.equal(room.movies.find(m => m.id === room.current)?.title,'Море')
  assert.deepEqual((await app.inject('/video/' + room.current)).rawPayload, upload.payload)
  const second = a.next()
  assert.equal((await app.inject(upload)).statusCode,201)
  const latest = await second
  assert.equal(latest.movies.length,3)
  assert.equal(latest.current,room.current)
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
    const client = await app.injectWS('/room',{headers},{onInit:ws => {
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
