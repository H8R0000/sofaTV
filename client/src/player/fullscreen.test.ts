import test from 'node:test'
import assert from 'node:assert/strict'
import { toggleRoomFullscreen } from './fullscreen.ts'

test('fullscreen targets the room containing the player and exits on a second click',async()=>{
  const calls:string[]=[]
  const room={requestFullscreen:async()=>{calls.push('room')}}
  const doc={fullscreenElement:null as typeof room|null,exitFullscreen:async()=>{calls.push('exit')}}
  const button={ownerDocument:doc,closest:(selector:string)=>selector==='.roomLayout'?room:null}
  await toggleRoomFullscreen(button)
  doc.fullscreenElement=room
  await toggleRoomFullscreen(button)
  assert.deepEqual(calls,['room','exit'])
})
