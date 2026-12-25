import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preferences, shouldHide } from './preferences.ts'

test('Windows product name is SofaTV',()=>{
  assert.equal(JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8')).productName,'SofaTV')
})

test('startup and tray default on and persist independently',()=>{
  const file=join(mkdtempSync(join(tmpdir(),'sofa-settings-')),'preferences.json')
  const writes:boolean[]=[]
  const open=()=>preferences(file,enabled=>writes.push(enabled))
  const settings=open()
  assert.deepEqual(settings.get(),{login:true,tray:true})
  settings.save(false,true)
  assert.deepEqual(open().get(),{login:false,tray:true})
  settings.save(false,false)
  settings.save(true,false)
  assert.deepEqual(open().get(),{login:true,tray:false})
  assert.deepEqual(writes,[true,false,true])
})

test('explicit exit, missing tray and disabled hiding always close the window',()=>{
  assert.ok(shouldHide(true,true,false))
  assert.ok(!shouldHide(true,true,true))
  assert.ok(!shouldHide(true,false,false))
  assert.ok(!shouldHide(false,true,false))
})
