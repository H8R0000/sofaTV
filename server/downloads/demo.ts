import { copyFileSync, existsSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type { Api } from './downloads.ts'

// Local preview uses an explicit synthetic fixture and never contacts a tracker.
export function demoApi(sample:string):Api|undefined {
  if (!existsSync(sample)) return
  let path='',hash='',state='pausedDL'
  const files=[3,4].map((n,index)=>({index,name:'Орбита S02E0'+n+'.mkv',size:statSync(sample).size,progress:0,priority:1}))
  return async(method,p)=>{
    if (method==='info') return path?[{hash,state,save_path:path,name:'Орбита · Сезон 2'}]:[]
    if (method==='add') {
      path=p.savepath
      hash=new URL(p.urls).searchParams.get('xt')!.slice(-40).toLowerCase()
      state='pausedDL'
      for (const f of files) {f.priority=1;f.progress=0}
    }
    if (method==='start') state='downloading'
    if (method==='stop') state='pausedDL'
    if (method==='filePrio') for(const id of p.id.split('|')) files[Number(id)].priority=Number(p.priority)
    if (method==='files') {
      if (state==='downloading') for(const f of files) if(f.priority && f.progress<1) {
        f.progress+=0.125
        if(f.progress===1) copyFileSync(sample,join(path,f.name))
      }
      return files
    }
    if (method==='delete') {
      for(const f of files) if(existsSync(join(path,f.name))) unlinkSync(join(path,f.name))
      path=''
    }
  }
}
