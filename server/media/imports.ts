import { resolve } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { Library } from '../library/library.ts'
import { convert, problem } from './convert.ts'
import type { Conversion } from '../../shared/playback.ts'
import { compareImports } from '../../shared/imports.ts'

export function conversionProgress(value:number,elapsed:number,completed:number,spent:number):Conversion {
  const percent=Math.min(99,Math.floor(value))
  const estimate=elapsed>=5 && percent>=2 ? elapsed*100/percent : undefined
  const average=completed ? spent/completed : estimate
  const duration=estimate ?? average
  return {percent,completed,average,remaining:duration===undefined ? undefined : Math.ceil(duration*(100-percent)/100)}
}

export function registerImports(app: FastifyInstance, library: Library, broadcast: () => void) {
  const {folder, imports, refresh, storage} = library
  let running:Promise<void>|undefined
  let closing=false
  async function drain() {
    let completed=0, spent=0
    while (!closing) {
      const job=[...imports].sort((a,b)=>compareImports(a[1],b[1])).find(([,m])=>!m.problem)
      if (!job) break
      const [name,item]=job
      item.priority=undefined
      const start=performance.now()
      let last=-Infinity
      const stage=(text:string,value:number)=>{
        const now=performance.now()
        if (item.stage===text && now-last<1000) return
        last=now
        item.stage=text
        item.conversion=conversionProgress(Math.max(value,item.conversion?.percent ?? 0),(now-start)/1000,completed,spent)
        broadcast()
      }
      stage('Анализ MKV',0)
      try {
        await convert(resolve(folder,name),()=>storage().free,stage)
        refresh()
        completed++
        spent+=(performance.now()-start)/1000
      } catch (error) {
        item.stage=undefined
        item.conversion=undefined
        item.problem=problem(error)
      }
    }
    // The next job's first stage publishes both changes in one snapshot.
    broadcast()
  }
  function processImports(retry=false) {
    if (retry) for (const item of imports.values()) item.problem=undefined
    if (!running && imports.size && !closing) running=drain().finally(()=>{running=undefined})
  }
  app.addHook('onReady',async()=>{processImports()})
  app.addHook('onClose',async()=>{closing=true;await running})
  return processImports
}
