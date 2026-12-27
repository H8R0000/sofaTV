import test from 'node:test'
import assert from 'node:assert/strict'
import { syncPlayer, type VideoPlayer, adjustMp4Rate, matchesCopy, bufferedAhead } from './playbackControl.ts'
import * as mp4 from './playbackControl.ts'

test('подсказка перемотки учитывает шаг, направление и границы фильма',()=>{
  assert.equal(mp4.seekCue(17.3,27.3),'+10 с')
  assert.equal(mp4.seekCue(12,7),'−5 с')
  assert.equal(mp4.seekCue(2.4,0),'−2,4 с')
  assert.equal(mp4.seekCue(59,60),'+1 с')
  assert.equal(mp4.seekCue(60,60),null)
  assert.equal(mp4.seekCue(0,NaN),null)
})

test('player shortcuts step by five seconds, clamp seeks and never steal chat input',()=>{
  assert.equal(mp4.shortcut('ArrowLeft',12,60,false,false),7)
  assert.equal(mp4.shortcut('ArrowRight',12,60,false,false),17)
  assert.equal(mp4.shortcut('ArrowLeft',2,60,false,false),0)
  assert.equal(mp4.shortcut('ArrowRight',58,60,false,false),60)
  assert.equal(mp4.shortcut(' ',12,60,false,false),'toggle')
  assert.equal(mp4.shortcut(' ',12,60,false,true),null)
  for (const key of [' ','ArrowLeft','ArrowRight']) assert.equal(mp4.shortcut(key,12,60,true,false),null)
})

test('up and down change local volume, including repeats, except while typing',()=>{
  assert.deepEqual(mp4.shortcut('ArrowUp',12,60,false,false),{volumeDelta:0.05})
  assert.deepEqual(mp4.shortcut('ArrowDown',12,60,false,true),{volumeDelta:-0.05})
  for (const key of ['ArrowUp','ArrowDown']) assert.equal(mp4.shortcut(key,12,60,true,false),null)
  assert.equal(mp4.adjustVolume(0.98,0.05),1)
  assert.equal(mp4.adjustVolume(0.02,-0.05),0)
  assert.equal(mp4.adjustVolume(0.55,0.05),0.6)
})

test('direct MP4 ignores distant byte estimates after a paused seek',()=>{
  const ranges={length:3,start:(i:number)=>[229,282,292.8][i],end:(i:number)=>[232.4,284.4,307.4][i]}
  const segments=mp4.bufferSegments(ranges,360,230)
  assert.equal(segments.length,1)
  assert.equal(segments[0].left,100*230/360)
  assert.ok(Math.abs(segments[0].width-100*2.4/360)<0.001)
  assert.deepEqual(mp4.bufferSegments(ranges,360,240),[])
})

test('native MP4 can start with enough data after seeking even with imprecise ranges',()=>{
  assert.equal(mp4.readyToStart(2.4,130,false,false,4),true)
  assert.equal(mp4.readyToStart(2.4,130,false,true,4),false)
  assert.equal(mp4.readyToStart(2.4,130,false,false,3),false)
})

test('HLS timeline preserves gaps after seeking and clips ranges to the duration',()=>{
  const ranges={length:2,start:(i:number)=>[0,30][i],end:(i:number)=>[10,50.02][i]}
  assert.deepEqual(mp4.bufferSegments(ranges,50),[{left:0,width:20},{left:60,width:40}])
  assert.deepEqual(mp4.bufferSegments(ranges,0),[])
  assert.deepEqual(mp4.bufferSegments(ranges,NaN),[])
})

test('MP4 readiness counts only contiguous data up to the end and excludes pending seeks',()=>{
  assert.equal(mp4.readyToStart(4,20,false,false),false)
  assert.equal(mp4.readyToStart(5,20,false,false),true)
  assert.equal(mp4.readyToStart(2,2,false,false),true)
  assert.equal(mp4.readyToStart(0,20,true,false),true)
  assert.equal(mp4.readyToStart(10,20,true,true),false)
})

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
import { initial } from '../../../shared/playback.ts'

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
