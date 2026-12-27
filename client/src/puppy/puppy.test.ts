import test from 'node:test'
import assert from 'node:assert/strict'
import { pose, place, walk, landing, floorEnd, mealStep, drop, nextOuting, greeting, lift } from './behavior.ts'

const browsing={room:false,playing:false,still:false,near:false,idle:0,outing:'walk'} as const

test('lifting overrides petting and idle sleep until the puppy is put down',()=>{
  assert.equal(pose({...browsing,carried:true,reaction:'happy'}),'carry')
  assert.equal(pose({...browsing,falling:true,near:true}),'fall')
  assert.equal(pose({...browsing,reaction:'land',near:true}),'land')
  assert.equal(pose({...browsing,carried:true,idle:65_000}),'carry')
  assert.equal(pose({...browsing,still:true}),'sit')
})

test('the puppy greets, walks, stops near the pointer and sleeps after a minute',()=>{
  assert.equal(pose({...browsing,reaction:'wave'}),'wave')
  assert.equal(pose(browsing),'walk')
  assert.equal(pose({...browsing,near:true}),'sit')
  assert.equal(pose({...browsing,reaction:'happy'}),'happy')
  assert.equal(pose({...browsing,reaction:'stretch'}),'stretch')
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

test('dragging clamps both axes but lets the paws lift off the floor immediately',()=>{
  assert.deepEqual(place(-10,110,400,120),{x:0,bottom:110})
  assert.deepEqual(place(500,9,400,120),{x:400,bottom:9})
  assert.deepEqual(place(390,110,180,60),{x:180,bottom:60})
})

test('walks stop before the bowl, dragging targets the bowl or the cushion',()=>{
  const bed={x:372,bottom:14}, bowl={x:270,bottom:0}
  assert.equal(floorEnd(400,bed,bowl),224)
  assert.deepEqual(landing(140,400,bed,bowl),{x:140,bottom:0})
  assert.deepEqual(landing(252,400,bed,bowl),{x:224,bottom:0})
  assert.equal(landing(288,400,bed,bowl),bowl)
  assert.equal(landing(316,400,bed,bowl),bed)
  assert.equal(landing(400,400,bed,bowl),bed)
  assert.deepEqual(landing(400,40,null,null),{x:40,bottom:0})
})

test('the puppy reaches the bowl from either side, eats there and steps clear',()=>{
  const bowl={x:270,bottom:0}
  const approach=mealStep({x:100,bottom:0},bowl,224,0,50,false)
  assert.equal(approach.action,'walk')
  assert.ok(approach.point.x>100 && approach.point.x<270)
  assert.equal(approach.eaten,0)
  const leaveBed=mealStep({x:372,bottom:14},bowl,224,0,50,false)
  assert.ok(leaveBed.point.x<372 && leaveBed.point.x>270)
  assert.equal(leaveBed.facing,-1)
  const bite=mealStep({x:269,bottom:0},bowl,224,0,50,false)
  assert.equal(bite.action,'eat')
  assert.deepEqual(bite.point,bowl)
  assert.equal(bite.facing,1)
  assert.equal(bite.eaten,50)
  const back=mealStep(bowl,bowl,224,2400,50,false)
  assert.equal(back.action,'walk')
  assert.ok(back.point.x<270 && back.point.x>224)
  assert.equal(mealStep({x:225,bottom:0},bowl,224,2400,50,false).action,'happy')
})

test('reduced motion skips the walk and resizing keeps the muzzle over the food',()=>{
  const bowl={x:80,bottom:0}, start={x:372,bottom:14}
  assert.deepEqual(mealStep(start,bowl,34,0,50,true).point,bowl)
  assert.deepEqual(mealStep(start,bowl,34,400,50,false).point,bowl)
  assert.deepEqual(mealStep(bowl,bowl,34,2400,50,true).point,{x:34,bottom:0})
})

test('gravity accelerates a drop, lands exactly on the seat and respects reduced motion',()=>{
  const from={x:300,bottom:320}, to={x:340,bottom:32}
  assert.deepEqual(drop(from,to,0),from)
  const first=drop(from,to,100), second=drop(from,to,200)
  assert.ok(first.x>300 && second.x<=340)
  assert.ok(first.bottom<320 && first.bottom-second.bottom>320-first.bottom)
  assert.deepEqual(drop(from,to,800),to)
  assert.deepEqual(drop(from,to,0,true),to)
  assert.deepEqual(drop(to,to,0),to)
})

test('a short tap stays a stroke, a hold lifts gently, a drag lifts immediately',()=>{
  assert.equal(lift(120,3),0)
  assert.ok(lift(320,0)>0 && lift(320,0)<12)
  assert.equal(lift(500,0),12)
  assert.equal(lift(40,8),12)
})

test('walks vary in length and alternate with sniffing or resting',()=>{
  assert.ok(nextOuting('sit',0).duration<nextOuting('sit',1).duration)
  assert.equal(nextOuting('walk',0).action,'sniff')
  assert.equal(nextOuting('walk',1).action,'sit')
  assert.equal(nextOuting('sniff',.5).action,'walk')
})

test('the puppy waves once on arrival and celebrates joining the same call',()=>{
  assert.equal(greeting('alone','pair'),'wave')
  assert.equal(greeting('pair','pair'),undefined)
  assert.equal(greeting('pair','call'),'love')
  assert.equal(greeting('call','pair'),undefined)
  assert.equal(greeting('call','alone'),undefined)
})
