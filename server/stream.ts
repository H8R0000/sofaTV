import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { prepareStream, tool } from './media/stream.ts'

if (import.meta.main) {
  const [, ,movie,source=movie,...names]=process.argv
  if (!movie || !/\.mp4$/i.test(movie) || !existsSync(movie))
    throw new Error('Укажите MP4 из медиатеки и при необходимости исходник с дорожками')
  const input=resolve(source)
  const probe=JSON.parse(execFileSync(tool('ffprobe'),['-v','error','-show_streams','-of','json',input],{encoding:'utf8'}))
  const audio=probe.streams.filter((s:{codec_type:string})=>s.codec_type==='audio')
  if (!audio.length || probe.streams.find((s:{codec_type:string})=>s.codec_type==='video')?.codec_name!=='h264')
    throw new Error('Нужны H.264 и хотя бы одна аудиодорожка')
  const labels=audio.map((s:{tags?:{title?:string,language?:string}},i:number)=>
    names[i] || s.tags?.title || (s.tags?.language || 'Аудио')+' '+(i+1))
  await prepareStream(movie,input,labels)
}
