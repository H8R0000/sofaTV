import test from 'node:test'
import assert from 'node:assert/strict'
import { themeFor } from './theme.ts'

test('snow is the default and saved themes survive a reload',()=>{
  assert.equal(themeFor(null),'snow')
  assert.equal(themeFor('missing'),'snow')
  for(const key of ['classic','blueberry','aurora','lagoon','mandarin','sakura','snow']) assert.equal(themeFor(key),key)
})
