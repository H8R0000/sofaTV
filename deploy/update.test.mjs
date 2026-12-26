import test from 'node:test'
import assert from 'node:assert/strict'
import { latest, verify, activate } from './update.mjs'

const asset = {name:'sofatv-server.tar.gz',digest:'sha256:'+'1'.repeat(64)}
const release = tag_name=>({tag_name,draft:false,prerelease:false,assets:[asset]})

test('highest newer stable package wins across missed releases',()=>{
  const list=[release('v0.9.9'),release('v0.12.0'),release('v0.11.9'),
    {...release('v0.13.0'),prerelease:true},{...release('v0.14.0'),draft:true},
    release('../v0.15.0'),release('v0.16.0-rc'),{...release('v0.17.0'),assets:[]}]
  assert.equal(latest(list,'v0.11.1').tag,'v0.12.0')
  assert.equal(latest(list,'v0.12.0'),undefined)
  assert.equal(latest(list,'v1.0.0'),undefined)
})

test('missing or invalid archive digest fails closed',()=>{
  for (const bad of [undefined,asset.digest,'sha256:']) assert.throws(()=>verify(Buffer.from('abc'),bad))
  verify(Buffer.from('abc'),'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})

function fixture({busy=false,broken=false}={}) {
  const events=[]
  const ops={
    prepare:async()=>{events.push('prepare');return !busy},
    point:tag=>events.push(tag),
    restart:()=>events.push('restart'),
    healthy:async tag=>{events.push('check '+tag);return !(broken && tag==='new')},
    reject:tag=>events.push('reject '+tag)
  }
  return {events,ops}
}
test('busy server keeps staged update without switching',async()=>{
  const {events,ops}=fixture({busy:true})
  assert.equal(await activate('old','new',true,ops),false)
  assert.deepEqual(events,['prepare'])
})
test('web-only switch needs neither drain nor restart',async()=>{
  const {events,ops}=fixture()
  assert.equal(await activate('old','new',false,ops),true)
  assert.deepEqual(events,['new','check new'])
})
test('server starts only after idle check, failed start restores previous release',async()=>{
  const {events,ops}=fixture({broken:true})
  await assert.rejects(activate('old','new',true,ops))
  assert.deepEqual(events,['prepare','new','restart','check new','old','restart','check old','reject new'])
})
test('failed web check restores website without restarting the server',async()=>{
  const {events,ops}=fixture({broken:true})
  await assert.rejects(activate('old','new',false,ops))
  assert.deepEqual(events,['new','check new','old','check old','reject new'])
})
