import test from 'node:test'
import assert from 'node:assert/strict'
import { canFit } from './storage.ts'

test('upload reserve is measured after accounting for the new file',()=>{
  assert.equal(canFit(21*1024**3,1024**3),true)
  assert.equal(canFit(21*1024**3,1024**3+1),false)
})
