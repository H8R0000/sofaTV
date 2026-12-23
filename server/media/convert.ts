import { execFile } from 'node:child_process'
import { existsSync, lstatSync, renameSync, unlinkSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { canFit } from '../../shared/storage.ts'
import { prepareStream, tool } from './stream.ts'

type Track={
  codec_name:string, codec_type:string, pix_fmt?:string, duration?:string,
  tags?:{language?:string,title?:string}, disposition?:{forced?:number,attached_pic?:number}
}
const run=promisify(execFile)
async function probe(path:string,source=false):Promise<{streams:Track[],format:{duration:string}}> {
  const {stdout}=await run(tool('ffprobe'),['-v','error','-protocol_whitelist','file',
    ...(source?['-f','matroska']:[]),'-show_streams','-show_format','-of','json',path],{windowsHide:true})
  return JSON.parse(stdout)
}
async function ffmpeg(args:string[]) {
  await run(tool('ffmpeg'),['-nostdin','-v','error','-xerror','-protocol_whitelist','file',...args],{windowsHide:true})
}
class ImportError extends Error {}

function subtitleFiles(tracks:Track[]) {
  const used=new Set<string>()
  return tracks.map(t=>{
    if (!['subrip','ass','ssa','webvtt','mov_text'].includes(t.codec_name))
      throw new ImportError('Неподдерживаемые субтитры')
    const lang=t.tags?.language?.toLowerCase() || 'und'
    const code=lang==='rus'?'ru':lang==='eng'?'en':lang==='jpn'?'ja':/^[a-z]{2,3}$/.test(lang)?lang:'und'
    const forced=t.disposition?.forced || /forc|форс/i.test(t.tags?.title ?? '')
    const prefix=code+(forced?'.forced':'')
    let name=prefix
    for(let n=2;used.has(name);n++) name=prefix+'.'+n
    used.add(name)
    return name
  })
}

export async function convert(source:string,free:()=>number,stage:(value:string)=>void) {
  const original=lstatSync(source,{bigint:true})
  const name=basename(source).slice(0,-4)+'.mp4'
  const target=source+'.ready'
  if (!original.isFile() || !original.size) throw new ImportError('Пустой файл')
  if (existsSync(target) || existsSync(join(dirname(source),name))) throw new ImportError('MP4 уже существует')
  const info=await probe(source,true)
  const duration=Number(info.format.duration)
  // WebVTT has no embedded fonts. Do not extract or install the attachments.
  const tracks=info.streams.filter(t=>{
    if (t.codec_type!=='attachment') return true
    if (t.codec_name==='ttf' || t.codec_name==='otf') return false
    throw new ImportError('Неподдерживаемое вложение MKV')
  })
  const videos=tracks.filter(t=>t.codec_type==='video')
  const audio=tracks.filter(t=>t.codec_type==='audio')
  const subtitles=subtitleFiles(tracks.filter(t=>t.codec_type==='subtitle'))
  if (videos.length!==1 || videos[0].disposition?.attached_pic || !audio.length ||
    tracks.length!==1+audio.length+subtitles.length || !(duration>0 && Number.isFinite(duration)))
    throw new ImportError('Неподдерживаемые дорожки MKV')
  const copy=videos[0].codec_name==='h264' && videos[0].pix_fmt==='yuv420p'
  const estimate=2*Math.max(Number(original.size),copy?0:duration*1000000)+duration*(audio.length+1)*24000
  if (!canFit(free(),estimate)) throw new ImportError('Недостаточно места')
  const temp=await mkdtemp(join(dirname(source),'.convert-'))
  try {
    const file=join(temp,name)
    stage('Подготовка MP4')
    // FFmpeg otherwise adds a chapter data stream to the two-track MP4.
    const args=['-f','matroska','-i',source,'-map_chapters','-1','-map','0:v:0','-map','0:a:0',
      ...(copy?['-c:v','copy']:['-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-threads','2']),
      '-c:a','aac','-ac','2','-b:a','192k','-movflags','+faststart',file]
    subtitles.forEach((code,i)=>args.push('-map','0:s:'+i,'-c:s','webvtt',file+'.'+code+'.vtt'))
    await ffmpeg(args)
    for(const code of subtitles) {
      const vtt=await readFile(file+'.'+code+'.vtt','utf8')
      if (!vtt.startsWith('WEBVTT') || !vtt.includes('-->')) throw new ImportError('Ошибка проверки субтитров')
    }
    stage('Озвучки')
    const labels=audio.map((t,i)=>t.tags?.title || (t.tags?.language || 'Аудио')+' '+(i+1))
    await prepareStream(file,source,labels,file)
    stage('Проверка')
    const valid=(seconds:number)=>Math.abs(seconds-duration)<=Math.min(2,duration*0.1)
    const mp4=await probe(file)
    if (!valid(Number(mp4.format.duration)) || mp4.streams.length!==2 ||
      mp4.streams.some(t=>!valid(Number(t.duration)))) throw new ImportError('Неполный MP4')
    for (const prefix of ['v',...audio.map((_,i)=>'a'+i)]) {
      const list=await readFile(join(file+'.hls',prefix+'.m3u8'),'utf8')
      const seconds=[...list.matchAll(/#EXTINF:([\d.]+)/g)].reduce((sum,m)=>sum+Number(m[1]),0)
      if (!valid(seconds) || !list.includes('#EXT-X-ENDLIST')) throw new ImportError('Неполный поток')
    }
    for (const path of [file,join(file+'.hls','master.m3u8')]) {
      await ffmpeg(['-threads','2','-i',path,'-map','0:v','-map','0:a','-f','null','-'])
    }
    const now=lstatSync(source,{bigint:true})
    if (original.ino!==now.ino || original.size!==now.size || original.mtimeNs!==now.mtimeNs ||
        existsSync(target) || existsSync(join(dirname(source),name))) throw new ImportError('Файл изменился')
    renameSync(temp,target)
    unlinkSync(source)
  } finally {
    await rm(temp,{recursive:true,force:true})
  }
}

export function problem(error:unknown) {
  if(error instanceof ImportError) return error.message
  if((error as NodeJS.ErrnoException)?.code==='ENOENT') return 'Проверьте FFmpeg и ffprobe'
  return 'Ошибка обработки MKV'
}
