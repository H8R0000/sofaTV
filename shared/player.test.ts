import test from 'node:test'
import assert from 'node:assert/strict'
import { syncPlayer, type VideoPlayer, adjustMp4Rate, matchesCopy, bufferedAhead } from './player.ts'

test('only contiguous MP4 data ahead of the playhead counts',()=>{
  const ranges={length:2,start:(i:number)=>[0,20][i],end:(i:number)=>[9,35][i]}
  assert.equal(bufferedAhead(ranges,6),3)
  assert.equal(bufferedAhead(ranges,10),0)
  assert.equal(bufferedAhead(ranges,24),11)
})

test('local MP4 checks size and samples before switching source',async()=>{
  const file=new Blob(['abcdef'])
  const calls:string[]=[]
  const read=async (range:string)=>{
    calls.push(range)
    return new Response(file,{status:206})
  }
  assert.equal(await matchesCopy(file,7,read),false)
  assert.equal(calls.length,0)
  assert.equal(await matchesCopy(file,6,read),true)
  assert.deepEqual(calls,['bytes=0-5'])
  assert.equal(await matchesCopy(new Blob(['abcdeg']),6,read),false)
})

test('MP4 never seeks to recover from stalls and adjusts speed only with buffer',()=>{
  const el={currentTime:10,paused:false,seeking:false,playbackRate:1,
    buffered:{length:1,start:()=>0,end:()=>12}} as unknown as HTMLVideoElement
  for (const target of [13,15,17]) adjustMp4Rate(el,target)
  assert.equal(el.currentTime,10)
  assert.equal(el.playbackRate,1)
  el.buffered.end=()=>40
  adjustMp4Rate(el,14)
  assert.equal(el.playbackRate,1.03)
  adjustMp4Rate(el,6)
  assert.equal(el.playbackRate,0.97)
  adjustMp4Rate(el,10.5)
  assert.equal(el.playbackRate,1)
})
import { initial } from './playback.ts'

function mock() {
  const calls: (number|string)[] = []
  const player:VideoPlayer = {
    play:async()=>{calls.push('play')}, pause:()=>calls.push('pause'),
    seek:pos=>calls.push(pos), getCurrentTime:()=>10, getDuration:()=>1000,
    isReady:()=>true, isPlaying:()=>true
  }
  return {player,calls}
}
test('drift tolerance, consecutive samples, cooldown and explicit seek',async()=>{
  const {player,calls}=mock()
  const state={...initial,playing:true}
  for(const ms of [11000,11000,12000,10700,12000]) await syncPlayer(player,state,ms)
  assert.deepEqual(calls,[])
  await syncPlayer(player,state,14000)
  assert.deepEqual(calls,[14])
  await syncPlayer(player,state,15000)
  await syncPlayer(player,state,16000)
  assert.deepEqual(calls,[14])
  await syncPlayer(player,{...state,position:10.4,updatedAt:16000},16000,true)
  assert.deepEqual(calls,[14,10.4])
})
test('remote seek on pause and playback after readiness',async()=>{
  const {player,calls}=mock()
  player.isReady=()=>false
  await syncPlayer(player,initial,0,true)
  assert.deepEqual(calls,[])
  player.isReady=()=>true
  player.isPlaying=()=>false
  await syncPlayer(player,{...initial,position:932},0,true)
  assert.deepEqual(calls,[932])
  await syncPlayer(player,{...initial,playing:true},10000,true)
  assert.deepEqual(calls,[932,'play'])
})
