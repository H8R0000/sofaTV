import test from 'node:test'
import assert from 'node:assert/strict'
import { themeFor } from './theme.ts'

test('blueberry is the default and all six saved themes survive a reload',()=>{
  assert.equal(themeFor(null),'blueberry')
  assert.equal(themeFor('missing'),'blueberry')
  for(const key of ['classic','blueberry','aurora','lagoon','mandarin','sakura']) assert.equal(themeFor(key),key)
})
