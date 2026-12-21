import test from 'node:test'
import assert from 'node:assert/strict'
import { rutubeId, readEvent } from './sources.ts'
import { rutubePlayer } from './rutube.ts'
import { syncPlayer } from './player.ts'
import { initial } from './playback.ts'

test('RUTUBE waits for readiness, uses seconds, skips correction in ads',async()=>{
  const sent:unknown[]=[]
  const p=rutubePlayer(message=>sent.push(message))
  const align=()=>syncPlayer(p,{...initial,position:30,playing:true},0,true)
  await align()
  assert.deepEqual(sent,[])
  p.update('player:ready',{})
  await align()
  assert.deepEqual(sent,[{type:'player:setCurrentTime',data:{time:30}},{type:'player:play',data:{}}])
  p.update('player:changeState',{state:'playing'})
  p.update('player:currentTime',{time:32})
  p.update('player:adStart',{})
  p.update('player:currentTime',{time:1})
  await align()
  assert.equal(sent.length,2)
  assert.equal(p.getCurrentTime(),32)
  p.update('player:adEnd',{})
  assert.equal(p.isReady(),true)
})
const id = 'a'.repeat(32)
test('lower controls reach both embeds despite stale or missing acknowledgements',async()=>{
  const sent:string[][]=[[],[]]
  const players=sent.map(log=>rutubePlayer(message=>log.push(message.type)))
  for(const p of players) p.update('player:ready',{})
  const play={...initial,playing:true,revision:1,action:'play' as const}
  const pause={...initial,revision:2,action:'pause' as const}
  for(const p of players) await syncPlayer(p,play,0)
  players[0].update('player:changeState',{state:'playing'})
  players[0].update('player:changeState',{state:'loading'})
  for(const p of players) await syncPlayer(p,pause,100)
  assert.deepEqual(sent,[['player:play','player:pause'],['player:play','player:pause']])
  for(const p of players) {
    p.update('player:changeState',{state:'playing'})
    await syncPlayer(p,pause,1600)
  }
  assert.deepEqual(sent[0],['player:play','player:pause','player:pause'])
})

test('seek retries when duration arrives and accepts both pause event names',async()=>{
  const sent:string[]=[]
  const p=rutubePlayer(message=>sent.push(message.type))
  const state={...initial,action:'seek' as const,position:72,revision:4}
  p.update('player:ready',{})
  await syncPlayer(p,state,0,true)
  p.update('player:currentTime',{time:0,duration:900})
  assert.equal(p.getDuration(),900)
  await syncPlayer(p,state,1600)
  assert.equal(sent.at(-1),'player:setCurrentTime')
  assert.equal(p.update('player:changeState',{state:'pause'}),false)
  assert.equal(p.update('player:changeState',{state:'paused'}),false)
  assert.equal(p.update('player:changeState',{state:'loading'}),undefined)
})

test('a late iframe can recover from a missed ready event',()=>{
  const p=rutubePlayer(()=>{})
  p.update('player:currentTime',{time:39,duration:7221})
  assert.equal(p.isReady(),true)
  assert.equal(p.getCurrentTime(),39)
})

test('panel controls the local iframe before the room replies, without echoing acknowledgements',()=>{
  const events:string[]=[]
  const p=rutubePlayer(message=>events.push(message.type))
  const send=(cmd:{type:string})=>events.push('room:'+cmd.type)
  p.update('player:ready',{})
  p.update('player:changeState',{state:'playing'})
  p.control({type:'pause'},send)
  assert.equal(p.update('player:changeState',{state:'pause'}),undefined)
  assert.equal(p.isPlaying(),false)
  assert.equal(p.takeLocalCommand({...initial,action:'pause'}),true)
  assert.equal(p.takeLocalCommand({...initial,action:'pause'}),false)
  p.control({type:'seek',position:16},send)
  assert.equal(p.takeLocalCommand({...initial,action:'seek',position:50}),false)
  p.control({type:'play'},send)
  assert.equal(p.update('player:changeState',{state:'playing'}),undefined)
  assert.equal(p.isPlaying(),true)
  assert.deepEqual(events,['player:pause','room:pause','player:setCurrentTime','room:seek','player:play','room:play'])
  assert.equal(p.update('player:changeState',{state:'pause'}),false)
})

test('periodic sync skips a confirmed local play',async()=>{
  const sent:string[]=[]
  const p=rutubePlayer(message=>sent.push(message.type))
  const state={...initial,playing:true,action:'play' as const,revision:1}
  p.update('player:ready',{})
  p.control({type:'play'},()=>{})
  p.takeLocalCommand(state)
  p.update('player:changeState',{state:'playing'})
  await syncPlayer(p,state,2000)
  assert.deepEqual(sent,['player:play'])
})

test('a seek confirmed within tolerance is not repeated',async()=>{
  const sent:string[]=[]
  const p=rutubePlayer(message=>sent.push(message.type))
  const state={...initial,playing:true,action:'seek' as const,position:72,revision:4}
  p.update('player:ready',{})
  p.update('player:changeState',{state:'playing'})
  await syncPlayer(p,state,0,true)
  p.update('player:currentTime',{time:73,duration:900})
  await syncPlayer(p,state,1400,'retry')
  assert.deepEqual(sent,['player:setCurrentTime'])
})
test('only public RUTUBE URLs, canonical ID without tracking',()=>{
  for (const path of ['video','play/embed','shorts'])
    assert.equal(rutubeId('https://rutube.ru/'+path+'/'+id+'/?r=abc'),id)
  for(const host of ['rutube.ru.example.com','youtube.com','rutube.ru@evil.ru','rutube.ru:1234'])
    assert.equal(rutubeId('https://'+host+'/video/'+id),null)
  for(const link of ['oops','https://rutube.ru/video/bad','javascript:alert(1)'])
    assert.equal(rutubeId(link),null)
})
test('ignore malformed messages and other origins',()=>{
  const msg={type:'player:ready',data:{}}
  assert.deepEqual(readEvent('https://rutube.ru',JSON.stringify(msg)),msg)
  assert.equal(readEvent('https://other.ru',msg),null)
  assert.equal(readEvent('https://rutube.ru','bad json'),null)
})
