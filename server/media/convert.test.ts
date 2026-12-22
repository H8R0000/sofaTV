import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { createApp } from '../app.ts'
import { convert } from './convert.ts'
import type { Snapshot } from '../../shared/playback.ts'

const local=resolve('.local-bin/ffmpeg.exe')
const ffmpeg=existsSync(local)?local:'ffmpeg'
const skip=spawnSync(ffmpeg,['-version']).status!==0 && 'FFmpeg отсутствует'

test('MKV queue skips a broken file, publishes checked audio and subtitles and removes only the converted source',
  {skip,timeout:30000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sofatv-convert-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,'Demo.S01E02.mkv')
  const bad=join(dir,'Demo.S01E01.mkv')
  await writeFile(bad,'broken')
  await writeFile(join(dir,'text.srt'),'1\n00:00:00,000 --> 00:00:01,000\nHello\n')
  execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','color=size=160x90:duration=2',
    '-f','lavfi','-i','sine=duration=2','-i',join(dir,'text.srt'),
    '-map','0:v','-map','1:a','-map','1:a','-map','2:s','-c:v','libx264','-c:a','aac',
    '-metadata:s:a:0','title=LF','-metadata:s:a:1','title=Jap','-metadata:s:s:0','language=rus',file])
  await assert.rejects(convert(file,()=>0,()=>{}),/Недостаточно места/)
  assert.ok(existsSync(file))
  const app=createApp(dir)
  await app.ready()
  t.after(async()=>{for(const socket of app.websocketServer.clients) socket.terminate();await app.close()})
  const state=await new Promise<Snapshot>((res,rej)=>{
    const timer=setTimeout(()=>rej(Error('No conversion result')),12000)
    app.injectWS('/room',{headers:{host:'localhost'}},{onInit:ws=>ws.on('message',raw=>{
      const snap:Snapshot=JSON.parse(String(raw))
      if(snap.movies.some(m=>m.stream) && snap.movies.some(m=>m.problem)) {
        clearTimeout(timer)
        res(snap)
      }
    })}).catch(rej)
  })
  assert.equal(state.movies.length,2)
  assert.equal(await readFile(bad,'utf8'),'broken')
  assert.equal(existsSync(file),false)
  const movie=state.movies.find(m=>m.stream)!
  assert.deepEqual(movie.subtitles,['ru'])
  const get=async(path:string)=>(await app.inject('/video/'+movie.id+path)).body
  assert.match(await get('/subtitles/ru'),/Hello/)
  assert.equal((await get('/stream/master.m3u8')).match(/TYPE=AUDIO/g)?.length,2)
})

test('a same-name MP4 protects both files from replacement',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sofatv-conflict-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const source=join(dir,'film.mkv')
  const existing=join(dir,'film.mp4')
  await writeFile(source,'source')
  await writeFile(existing,'ready')
  await assert.rejects(convert(source,()=>Infinity,()=>{}),/уже существует/)
  assert.equal(await readFile(source,'utf8'),'source')
  assert.equal(await readFile(existing,'utf8'),'ready')
})
