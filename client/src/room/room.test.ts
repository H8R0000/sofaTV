import test from 'node:test'
import assert from 'node:assert/strict'
import { roomLabel, callAction, callPing, paneSize, dragPanes } from './room.ts'

test('call ping uses the selected WebRTC route and never invents missing measurements',()=>{
  const stats=new Map([
    ['old',{type:'candidate-pair',currentRoundTripTime:0.31}],
    ['active',{type:'candidate-pair',currentRoundTripTime:0.0327}],
    ['transport',{type:'transport',selectedCandidatePairId:'active'}]
  ])
  assert.equal(callPing(stats),33)
  stats.delete('active')
  assert.equal(callPing(stats),null)
  stats.delete('transport')
  assert.equal(callPing(stats),null)
})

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
  assert.deepEqual(callAction(0),{label:'Войти в звонок',disabled:false})
  assert.deepEqual(callAction(1),{label:'Присоединиться',disabled:false})
  assert.equal(callAction(2).disabled,true)
})
