import test from 'node:test'
import assert from 'node:assert/strict'
import { toggleRoomFullscreen, videoClicks } from './fullscreen.ts'

test('double click cancels the pending playback command and only expands the room',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const clicks=videoClicks()
  let commands=0,expanded=0
  const toggle=()=>commands++
  clicks.single(toggle)
  clicks.single(toggle)
  clicks.double({closest:()=>({requestFullscreen:async()=>{expanded++}}),
    ownerDocument:{fullscreenElement:null,exitFullscreen:async()=>{}}})
  t.mock.timers.tick(1000)
  assert.equal(commands,0)
  assert.equal(expanded,1)
  clicks.single(toggle)
  t.mock.timers.tick(1000)
  assert.equal(commands,1)
  clicks.single(toggle)
  clicks.cancel()
  t.mock.timers.tick(1000)
  assert.equal(commands,1)
})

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
