import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, applyCommand, positionAt, isNewer, localPlayback } from './playback.ts'

test('a late viewer uses elapsed server time with either clock skew',()=>{
  const state=applyCommand(initial,{type:'play'},5000)
  for (const now of [100,900000]) {
    assert.equal(positionAt(localPlayback(state,12000,now),now+1000),8)
  }
})

test('pause freezes time and seek preserves pause', () => {
  const started = applyCommand(initial, { type: 'play' }, 1000)
  const paused = applyCommand(started, { type: 'pause' }, 6000)
  assert.equal(positionAt(paused, 10000), 5)
  const seek = applyCommand(paused, { type: 'seek', position: 932 }, 12000)
  assert.equal(positionAt(seek, 13000), 932)
  assert.equal(seek.playing, false)
  assert.equal(seek.revision, 3)
  assert.equal(isNewer(seek, paused), false)
  assert.equal(isNewer(seek, seek), false)
  const playing = applyCommand(seek, { type: 'play' }, 15000)
  assert.equal(positionAt(playing, 15500), 932.5)
  assert.equal(isNewer(seek, playing), true)
})

test('seek while playing, ignore invalid input', () => {
  const started = applyCommand(initial, {type: 'play'}, 0)
  const seek = applyCommand(started, {type: 'seek', position: 40}, 2000)
  assert.equal(positionAt(seek, 3000), 41)
  for (const input of [null, {}, {type:'seek',position:-1}, {type:'seek',position:Infinity}, {type:'seek',position:'3'}]) {
    assert.equal(applyCommand(seek, input, 3000), seek)
  }
})
