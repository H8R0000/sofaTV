import test from 'node:test'
import assert from 'node:assert/strict'
import { cancelledCapture, screenChannels, sendScreen } from './screen.ts'

test('отмена выбора в Electron и браузере не скрывает другие ошибки захвата',()=>{
  assert.equal(cancelledCapture(new DOMException('','NotAllowedError')),true)
  assert.equal(cancelledCapture(new DOMException('Invalid capture constraints','AbortError')),true)
  assert.equal(cancelledCapture(new DOMException('Source lost','AbortError')),false)
  assert.equal(cancelledCapture(new DOMException('','NotReadableError')),false)
})

test('screen uses dedicated senders, supports silent sources and detaches both tracks',async()=>{
  const sent:unknown[]=[]
  const channels=['audio','video','video','audio'].map((kind,index)=>({
    receiver:{track:{kind}},sender:{replaceTrack:async(track:unknown)=>{sent.push([index,track])}}
  })) as unknown as RTCRtpTransceiver[]
  const screen=screenChannels(channels)!
  assert.equal(screen.video,channels[2])
  assert.equal(screen.audio,channels[3])
  assert.equal(screenChannels(channels.slice(0,2)),null)
  const audio:string[]=[]
  const stream={getVideoTracks:()=>['screen'],getAudioTracks:()=>audio} as unknown as MediaStream
  await sendScreen(screen,stream)
  audio.push('sound')
  await sendScreen(screen,stream)
  await sendScreen(screen,null)
  assert.deepEqual(sent,[[2,'screen'],[3,null],[2,'screen'],[3,'sound'],[2,null],[3,null]])
})
