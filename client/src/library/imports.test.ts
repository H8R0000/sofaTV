import test from 'node:test'
import assert from 'node:assert/strict'
import { queueSummary, timeLeft } from './imports.ts'

test('queue includes finished files and current progress, not failures',()=>{
  const current={conversion:{percent:50,completed:1,remaining:60,average:100}}
  assert.deepEqual(queueSummary([current,{}, {problem:'Ошибка'}]),{completed:1,total:3,percent:50,remaining:160})
  assert.equal(queueSummary([{problem:'Ошибка'}]),undefined)
  assert.equal(queueSummary([{},{}]),undefined)
  assert.equal(queueSummary([{conversion:{completed:0,percent:99}}])?.remaining,undefined)
  assert.equal(timeLeft(30),'меньше минуты')
  assert.equal(timeLeft(160),'≈ 3 мин')
  assert.equal(timeLeft(3900),'≈ 1 ч 5 мин')
})
