import test from 'node:test'
import assert from 'node:assert/strict'
import { frame } from './sprite.ts'

test('the seated puppy matches the outline and tilted eye highlights of concept 5 at 80 px',()=>{
  const image=frame('sit',0)
  const span=(y:number)=>[image[y].findIndex(Boolean),image[y].findLastIndex(Boolean)]
  assert.deepEqual(span(3),[18,23])
  assert.deepEqual(span(16),[14,65])
  assert.deepEqual(span(35),[12,65])
  assert.deepEqual(span(64),[8,57])
  for(const [x,y] of [[35,30],[48,26]]) {
    assert.equal(image[y][x],'#fff8f1')
    assert.equal(image[y+2][x],'#2c130b')
  }
})

test('all puppy poses fit the canvas and have distinct silhouettes',()=>{
  const poses=['sit','happy','walk','sleep','carry','fall','land','wave','love','sniff','stretch','eat'] as const
  const images=poses.map(action=>frame(action,0))
  assert.equal(new Set(images.map(image=>image.map(row=>row.map(Boolean).join()).join())).size,poses.length)
  for(const action of poses) for(let tick=0;tick<40;tick++) {
    const image=frame(action,tick)
    assert.equal(image.length,80)
    for(const row of image) assert.equal(row.length,80)
  }
})

test('landing bends the legs while paws stay planted, carrying swings with the hand',()=>{
  const top=(action:'land'|'sit',tick:number)=>frame(action,tick).findIndex(row=>row.some(Boolean))
  assert.ok(top('land',1)>top('sit',0)+3)
  assert.ok(top('land',3)<top('land',1))
  for(const action of ['land','sniff','stretch','wave','love'] as const) for(let tick=0;tick<16;tick++)
    assert.equal(frame(action,tick).findLastIndex(row=>row.some(Boolean)),77,action)
  assert.notDeepEqual(frame('carry',0,-1).slice(60),frame('carry',0,1).slice(60))
})

test('eating dips the muzzle repeatedly while keeping the paws on the ground',()=>{
  const top=(tick:number)=>frame('eat',tick).findIndex(row=>row.some(Boolean))
  assert.ok(top(4)>top(0)+10)
  assert.ok(top(4)>top(7))
  assert.ok(top(10)>top(7))
  assert.ok(top(23)<top(18))
  // Верх полной порции на строке 52, остатки на 58. Глаза выше корма.
  assert.ok(top(4)+32<52)
  assert.ok(top(16)>top(4) && top(16)+32<58)
  for(let tick=0;tick<24;tick++)
    assert.equal(frame('eat',tick).findLastIndex(row=>row.some(Boolean)),77)
})

test('outstretched paws stay connected to the body',()=>{
  for(const action of ['sniff','stretch','fall','carry','wave','walk','eat'] as const) for(let tick=0;tick<24;tick++) {
    const image=frame(action,tick)
    const stack=[[40,48]]
    while (stack.length) {
      const [x,y]=stack.pop()!
      if (!image[y]?.[x]) continue
      image[y][x]=''
      stack.push([x-1,y],[x+1,y],[x,y-1],[x,y+1])
    }
    assert.ok(!image.some(row=>row.some(Boolean)),action+' '+tick)
  }
})

test('petting never opens a gap between the chin and collar',()=>{
  const forehead=frame('sit',0).findIndex(row=>row.some(Boolean))
  for(let tick=0;tick<24;tick++) {
    const image=frame('happy',tick)
    assert.ok(image.findIndex(row=>row.some(Boolean))>=forehead,'the head lifted away from the collar')
    for(let y=44;y<=52;y++) assert.ok(image[y].slice(35,47).every(Boolean),`tick ${tick}, row ${y}`)
  }
})

test('carried paws swing below the chest while the head stays steady',()=>{
  const a=frame('carry',0), b=frame('carry',2)
  assert.deepEqual(a.slice(0,40),b.slice(0,40))
  assert.notDeepEqual(a.slice(65),b.slice(65))
  assert.notDeepEqual(a.slice(25,45),frame('sit',0).slice(25,45))
})

test('sleeping rests the chin on two pale paws, with no tail under the chin',()=>{
  const image=frame('sleep',0)
  const toes=image.slice(71,78).flatMap(row=>row.slice(36,68))
  assert.ok(toes.filter(pixel=>pixel==='#fff8f1').length>65)
})

test('walking keeps the chest above the paws and a compact stance',()=>{
  for(let tick=0;tick<8;tick++) {
    const image=frame('walk',tick)
    const legs=image.slice(72).flatMap(row=>row.map((color,x)=>color?x:0)).filter(Boolean)
    assert.ok(Math.max(...legs)-Math.min(...legs)<=42)
    assert.ok(image.slice(66,71).some(row=>row.slice(33,50).includes('#ed9144')))
  }
})

test('walking keeps at least one paw on the same baseline as sitting',()=>{
  const floor=frame('sit',0).findLastIndex(row=>row.some(Boolean))
  for(let tick=0;tick<8;tick++) {
    assert.equal(frame('walk',tick).findLastIndex(row=>row.some(Boolean)),floor)
  }
})

test('the paws step, the tail wags and the sleeping puppy breathes',()=>{
  assert.notDeepEqual(frame('walk',0).slice(-6),frame('walk',2).slice(-6))
  const tail=(tick:number)=>frame('sit',tick).slice(54).map(row=>row.slice(0,20))
  assert.notDeepEqual(tail(0),tail(2))
  assert.notDeepEqual(frame('sleep',0),frame('sleep',12))
})
