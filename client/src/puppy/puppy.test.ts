import test from 'node:test'
import assert from 'node:assert/strict'
import { pose, place, walk } from './behavior.ts'

const browsing={room:false,playing:false,still:false,near:false,pet:false,carried:false,idle:0,elapsed:4000}

test('lifting overrides petting and idle sleep until the puppy is put down',()=>{
  assert.equal(pose({...browsing,carried:true,pet:true}),'carry')
  assert.equal(pose({...browsing,carried:true,idle:65_000}),'carry')
  assert.equal(pose({...browsing,still:true}),'sit')
})

test('the puppy greets, walks, stops near the pointer and sleeps after a minute',()=>{
  assert.equal(pose({...browsing,elapsed:0}),'sit')
  assert.equal(pose(browsing),'walk')
  assert.equal(pose({...browsing,near:true}),'sit')
  assert.equal(pose({...browsing,pet:true}),'happy')
  assert.equal(pose({...browsing,idle:60_000}),'sleep')
  assert.equal(pose({...browsing,still:true}),'sit')
})

test('playback affects only the room, pausing wakes the puppy even after a long movie',()=>{
  assert.equal(pose({...browsing,playing:true}),'walk')
  assert.equal(pose({...browsing,room:true,playing:true}),'sleep')
  assert.equal(pose({...browsing,room:true,idle:90_000}),'sit')
})

test('walking turns back at both ends and stays inside a narrow window',()=>{
  assert.deepEqual(walk(99,1,100,4),{x:100,direction:-1})
  assert.deepEqual(walk(2,-1,100,4),{x:0,direction:1})
  assert.deepEqual(walk(75,-1,100,4),{x:71,direction:-1})
  assert.equal(walk(5,1,0,4).x,0)
})

test('dragging clamps both axes, snaps to the floor and keeps a pinned position on resize',()=>{
  assert.deepEqual(place(-10,110,400,120),{x:0,bottom:110})
  assert.deepEqual(place(500,9,400,120),{x:400,bottom:0})
  assert.deepEqual(place(390,110,180,60),{x:180,bottom:60})
})
