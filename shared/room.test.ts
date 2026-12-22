import test from 'node:test'
import assert from 'node:assert/strict'
import { toggleRoomFullscreen } from '../client/src/fullscreen.ts'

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
import { roomLabel, callAction, paneSize, dragPanes } from './room.ts'

test('dragging a seam moves only that axis, the junction moves both',()=>{
  const start={sidebar:320,chat:200}
  assert.deepEqual(dragPanes(start,'sidebar',-25,30),{sidebar:345})
  assert.deepEqual(dragPanes(start,'chat',-25,30),{chat:170})
  assert.deepEqual(dragPanes(start,'corner',-25,30),{sidebar:345,chat:170})
})

test('splitters keep the movie, participants and chat usable',()=>{
  assert.equal(paneSize('sidebar',10,1200),260)
  assert.equal(paneSize('sidebar',900,940),380)
  assert.equal(paneSize('chat',0,640),150)
  assert.equal(paneSize('chat',500,640),380)
  assert.equal(paneSize('sidebar',329,1200),329)
})

test('local and shared rooms are distinguishable before opening the panel',()=>{
  assert.equal(roomLabel('127.0.0.1'),'Локально')
  assert.equal(roomLabel('localhost'),'Локально')
  assert.equal(roomLabel('home.example.ts.net'),'Tailscale')
  assert.equal(roomLabel('192.168.1.10'),'По сети')
})

test('voice distinguishes empty room, outgoing and incoming calls',()=>{
  assert.deepEqual(callAction(1,0),{label:'Ждём собеседника',disabled:true})
  assert.deepEqual(callAction(2,0),{label:'Войти в звонок',disabled:false})
  assert.deepEqual(callAction(2,1),{label:'Присоединиться',disabled:false})
  assert.equal(callAction(3,2).disabled,true)
})
