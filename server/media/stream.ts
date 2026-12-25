import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

export function tool(name:'ffmpeg'|'ffprobe') {
  const local=resolve(import.meta.dirname,'../../.local-bin',name+(process.platform==='win32'?'.exe':''))
  return existsSync(local)?local:name
}

export function masterPlaylist(labels:string[],init:Buffer) {
  const index=init.indexOf('avcC')
  if (index<0 || init.length<index+8) throw new Error('Нет описания H.264')
  const codec=init.toString('hex',index+5,index+8)
  const tracks=labels.map((label,i)=>{
    const name=label.replace(/["\r\n]/g,' ').trim() || String(i+1)
    return '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="'+name+'",DEFAULT='+
      (i===0?'YES':'NO')+',AUTOSELECT=YES,URI="a'+i+'.m3u8"'
  })
  return ['#EXTM3U','#EXT-X-VERSION:7',...tracks,
    '#EXT-X-STREAM-INF:BANDWIDTH=12000000,CODECS="avc1.'+codec+',mp4a.40.2",AUDIO="audio"','v.m3u8',''].join('\n')
}

export function ffmpeg(args:string[],report?:(seconds:number)=>void,cwd?:string) {
  return new Promise<void>((resolve,reject)=>{
    const process=spawn(tool('ffmpeg'),['-nostdin','-v','error','-xerror','-protocol_whitelist','file',
      ...(report?['-progress','pipe:1','-nostats']:[]),...args],
      {cwd,windowsHide:true,stdio:['ignore','pipe','pipe']})
    let error=''
    process.stderr.on('data',chunk=>{error=(error+chunk).slice(-2000)})
    createInterface({input:process.stdout}).on('line',line=>{
      const match=/^out_time_us=(\d+)$/.exec(line)
      if (match) report?.(Number(match[1])/1e6)
    })
    process.once('error',reject)
    process.once('close',code=>code===0?resolve():reject(new Error(error || 'FFmpeg '+code)))
  })
}

export async function prepareStream(movie:string,input:string,labels:string[],video=input,
  progress?:{duration:number,report:(fraction:number)=>void}) {
  const target=resolve(movie)+'.hls'
  if (existsSync(target)) throw new Error('Поток уже существует')
  const cwd=mkdtempSync(target+'.tmp-')
  function output(prefix:string) {
    return ['-f','hls','-hls_time','6','-hls_playlist_type','vod','-hls_segment_type','fmp4',
      '-hls_fmp4_init_filename',prefix+'-init.mp4','-hls_segment_filename',prefix+'-%d.m4s',prefix+'.m3u8']
  }
  try {
    const jobs=[['-i',video,'-map','0:v:0','-c:v','copy',...output('v')]]
    for (let i=0;i<labels.length;i++)
      jobs.push(['-i',input,'-map','0:a:'+i,'-c:a','aac','-ac','2','-b:a','160k',...output('a'+i)])
    const fractions=jobs.map(()=>0)
    for(let i=0;i<jobs.length;i+=3) {
      const results=await Promise.allSettled(jobs.slice(i,i+3).map(async (args,index)=>{
        function update(value:number) {
          fractions[i+index]=Math.max(fractions[i+index],Math.min(1,value))
          progress?.report(fractions.reduce((a,b)=>a+b,0)/jobs.length)
        }
        await ffmpeg(['-threads','1',...args],progress?seconds=>update(seconds/progress.duration):undefined,cwd)
        update(1)
      }))
      for (const result of results) if (result.status==='rejected') throw result.reason
    }
    writeFileSync(resolve(cwd,'master.m3u8'),masterPlaylist(labels,readFileSync(resolve(cwd,'v-init.mp4'))))
    renameSync(cwd,target)
  } finally {
    rmSync(cwd,{recursive:true,force:true})
  }
}
