import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { downloads } from './downloads.ts'
import { openLibrary } from '../library/library.ts'

test('foreign torrents and stale commands cannot remove files', async t=>{
  const root=mkdtempSync(join(tmpdir(),'sofa-cancel-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const hash='b'.repeat(40)
  let owner='external',path='',removed=false
  const job=downloads(openLibrary(root,new Map()),async(method,p)=>{
    if(method==='info') return owner?[{hash,save_path:owner}]:[]
    if(method==='add') {path=owner=p.savepath;return}
    if(method==='delete') {removed=true;owner='';return}
    throw Error(method)
  },()=>assert.fail('cancel must not publish files'))
  const add={action:'add',magnet:'magnet:?xt=urn:btih:'+hash}
  await assert.rejects(job.command(add))
  owner=''
  await job.command(add)
  const id=job.status()!.id
  await assert.rejects(job.command({action:'cancel',id:'stale'}))
  owner='external'
  await assert.rejects(job.command({action:'cancel',id}))
  assert.equal(removed,false)
  owner=path
  await job.command({action:'cancel',id})
  await job.tick()
  await job.tick()
  assert.ok(removed)
  assert.equal(job.status(),null)
})

test('magnet waits for selection, reserves disk, resumes after restart and publishes only completed picks',async t=>{
  const root=mkdtempSync(join(tmpdir(),'sofa-job-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const library=openLibrary(root,new Map())
  const hash='a'.repeat(40)
  const magnet='magnet:?xt=urn:btih:'+hash
  let path='', state='pausedDL', deleted=false
  const files=['Test S01E01.mp4','Test S01E02.mkv','cover.jpg'].map((name,index)=>({index,name,size:4,progress:0,priority:1}))
  const api=async(method:string,p:Record<string,string>)=>{
    switch(method){
      case 'info':return path && !deleted ? [{hash,save_path:path,state,name:'Test'}] : []
      case 'add':assert.equal(p.stopCondition,'MetadataReceived');path=p.savepath;return
      case 'files':return files
      case 'filePrio':for (const i of p.id.split('|')) files[Number(i)].priority=Number(p.priority);return
      case 'start':state='downloading';return
      case 'stop':state='pausedDL';return
      case 'delete':assert.equal(p.deleteFiles,'true');rmSync(join(path,files[0].name));deleted=true;return
      default:throw Error(method)
    }
  }
  let published=0
  const open=()=>downloads(library,api,()=>{published++;library.refresh()})
  let job=open()
  await assert.rejects(job.command({action:'add',magnet:'https://example.org'}))
  await job.command({action:'add',magnet})
  await job.tick()
  const id=job.status()!.id
  assert.equal(job.status()!.files.length,2)
  await assert.rejects(job.command({action:'start',id,indices:[2]}))
  library.storage=()=>({free:1,total:1})
  await assert.rejects(job.command({action:'start',id,indices:[0]}))
  library.storage=()=>({free:1e12,total:1e12})
  await job.command({action:'start',id,indices:[0]})
  assert.deepEqual(files.map(f=>f.priority),[1,0,0])
  job=open()
  await job.tick()
  assert.equal(published,0)
  writeFileSync(join(path,files[0].name),'film')
  files[0].progress=1
  for(let i=0;i<4;i++) await job.tick()
  assert.equal(published,1)
  assert.ok(deleted)
  assert.equal(library.movies.length,1)
  assert.ok(existsSync(join(root,[...library.files.values()][0])))
  assert.equal(job.status(),null)
})
