import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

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

if (import.meta.main) {
  const [, ,movie,source=movie,...names]=process.argv
  if (!movie || !/\.mp4$/i.test(movie) || !existsSync(movie))
    throw new Error('Укажите MP4 из медиатеки и при необходимости исходник с дорожками')
  const target=resolve(movie)+'.hls'
  if (existsSync(target)) throw new Error('Поток уже существует')
  const input=resolve(source)
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',input],{encoding:'utf8'}))
  const audio=probe.streams.filter((s:{codec_type:string})=>s.codec_type==='audio')
  if (!audio.length || probe.streams.find((s:{codec_type:string})=>s.codec_type==='video')?.codec_name!=='h264')
    throw new Error('Нужны H.264 и хотя бы одна аудиодорожка')
  const labels=audio.map((s:{tags?:{title?:string,language?:string}},i:number)=>
    names[i] || s.tags?.title || (s.tags?.language || 'Аудио')+' '+(i+1))
  const cwd=mkdtempSync(target+'.tmp-')
  function output(prefix:string) {
    return ['-f','hls','-hls_time','6','-hls_playlist_type','vod','-hls_segment_type','fmp4',
      '-hls_fmp4_init_filename',prefix+'-init.mp4','-hls_segment_filename',prefix+'-%d.m4s',prefix+'.m3u8']
  }
  try {
    const jobs=[['-map','0:v:0','-c:v','copy',...output('v')]]
    for (let i=0;i<audio.length;i++)
      jobs.push(['-map','0:a:'+i,'-c:a','aac','-ac','2','-b:a','160k',...output('a'+i)])
    const results=await Promise.allSettled(jobs.map(args=>
      promisify(execFile)('ffmpeg',['-nostdin','-v','error','-threads','1','-i',input,...args],{cwd})))
    for (const result of results) if (result.status==='rejected') throw result.reason
    writeFileSync(resolve(cwd,'master.m3u8'),masterPlaylist(labels,readFileSync(resolve(cwd,'v-init.mp4'))))
    renameSync(cwd,target)
  } finally {
    rmSync(cwd,{recursive:true,force:true})
  }
}
