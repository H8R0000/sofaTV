import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { tool } from './stream.ts'

const run=promisify(execFile)
const input=['-v','error','-protocol_whitelist','file','-f','mov']
const options={windowsHide:true,timeout:12000}

async function extract(file:string) {
  const {stdout}=await run(tool('ffprobe'),[
    ...input,'-show_entries','format=duration','-of','csv=p=0',file
  ],options)
  const duration=Number(stdout)
  if (!Number.isFinite(duration) || duration<=0) throw Error('Нет длительности')
  const {stdout:image}=await run(tool('ffmpeg'),[
    '-nostdin',...input,'-ss',String(Math.min(20,duration*0.15)),'-threads','1','-i',file,
    '-map','0:V:0','-frames:v','1','-vf','scale=768:432:force_original_aspect_ratio=decrease',
    '-c:v','mjpeg','-q:v','5','-threads','1','-f','image2pipe','pipe:1'
  ],{...options,encoding:'buffer'})
  if (!image.length) throw Error('Кадр недоступен')
  return {image,duration}
}

export function previewCache() {
  const saved=new Map<string,Awaited<ReturnType<typeof extract>>>()
  const pending=new Map<string,ReturnType<typeof extract>>()
  // Two workers per server, even when both viewers open a large library.
  const lanes=[Promise.resolve(),Promise.resolve()]
  let next=0
  return function preview(key:string,file:string) {
    const hit=saved.get(key)
    if (hit) {
      saved.delete(key)
      saved.set(key,hit)
      return Promise.resolve(hit)
    }
    const waiting=pending.get(key)
    if (waiting) return waiting
    const lane=next++ % lanes.length
    const job=lanes[lane].then(()=>extract(file)).then(result=>{
      if (saved.size>=96) saved.delete(saved.keys().next().value!)
      saved.set(key,result)
      return result
    }).finally(()=>pending.delete(key))
    pending.set(key,job)
    lanes[lane]=job.then(()=>{},()=>{})
    return job
  }
}
