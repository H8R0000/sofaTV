import { resolve } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { Library } from '../library/library.ts'
import { convert, problem } from './convert.ts'

export function registerImports(app: FastifyInstance, library: Library, broadcast: () => void) {
  const {folder, imports, refresh, storage} = library
  let running:Promise<void>|undefined
  let closing=false
  async function drain() {
    while (!closing) {
      const job=[...imports].find(([,m])=>!m.problem)
      if (!job) return
      const [name,item]=job
      const stage=(text:string)=>{item.stage=text;broadcast()}
      stage('Анализ MKV')
      try {
        await convert(resolve(folder,name),()=>storage().free,stage)
        refresh()
      } catch (error) {
        item.stage=undefined
        item.problem=problem(error)
      }
      broadcast()
    }
  }
  function processImports(retry=false) {
    if (retry) for (const item of imports.values()) item.problem=undefined
    if (!running && imports.size && !closing) running=drain().finally(()=>{running=undefined})
  }
  app.addHook('onReady',async()=>{processImports()})
  app.addHook('onClose',async()=>{closing=true;await running})
  return processImports
}
