import test from 'node:test'
import assert from 'node:assert/strict'
import { compareImports, prioritize } from './imports.ts'
import type { Movie } from './playback.ts'

test('episodes follow season and number, manual priority never interrupts the current file',()=>{
  const jobs:Movie[]=['Show.S02E10','Show.S2E3','Show.S01E08','Broken'].map(title=>({id:title,title,pending:true}))
  const [ten,three,eight,bad]=jobs
  bad.problem='Ошибка'
  const order=()=>[...jobs].sort(compareImports)
  assert.deepEqual(order(),[eight,three,ten,bad])
  eight.stage='Проверка'
  prioritize(jobs,ten.id)
  assert.deepEqual(order(),[eight,ten,three,bad])
  prioritize(jobs,bad.id)
  prioritize(jobs,eight.id)
  assert.deepEqual(order(),[eight,ten,three,bad])
  prioritize(jobs,three.id)
  assert.deepEqual(order(),[eight,three,ten,bad])
  assert.equal(jobs.filter(m=>m.priority).length,1)
})
