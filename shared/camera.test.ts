import test from 'node:test'
import assert from 'node:assert/strict'
import { attachCamera } from './camera.ts'

test('switches only the video sender and releases the camera on stop',async()=>{
  const calls:unknown[]=[]
  const track={stop:()=>calls.push('stop')} as unknown as MediaStreamTrack
  const sender={replaceTrack:async (next:MediaStreamTrack|null)=>{calls.push(next)}}
  const release=await attachCamera(sender,track)
  release()
  assert.deepEqual(calls,[track,'stop',null])
})

test('failed camera attachment releases the track',async()=>{
  let stopped=false
  const track={stop:()=>{stopped=true}} as MediaStreamTrack
  await assert.rejects(attachCamera({replaceTrack:async()=>{throw Error('closed')}},track))
  assert.ok(stopped)
})
