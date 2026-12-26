import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { createApp } from '../app.ts'
import { convert, fontAttachment, verificationArgs } from './convert.ts'
import { conversionProgress } from './imports.ts'
import { ffmpeg as runWithProgress } from './stream.ts'
import type { Snapshot } from '../../shared/playback.ts'

test('unknown font codecs require both the font MIME and matching extension',()=>{
  const attachment=(filename:string,mimetype:string,codec_name?:string)=>
    fontAttachment({codec_type:'attachment',codec_name,tags:{filename,mimetype}})
  assert.ok(attachment('GandhiSans-Bold.otf','font/otf','unknown'))
  assert.ok(attachment('tahomaitalic.ttf','font/ttf'))
  assert.ok(!attachment('notes.txt','font/ttf'))
  assert.ok(!attachment('font.ttf','font/otf'))
  assert.ok(!attachment('font.ttf','text/plain'))
  assert.ok(!attachment('font.ttf','font/ttf','other'))
})

test('verification decodes video once in HLS and checks sound in both outputs',()=>{
  const mp4=verificationArgs('movie.mp4',false)
  const hls=verificationArgs('master.m3u8',true)
  assert.deepEqual(mp4.slice(mp4.indexOf('-c:v'),mp4.indexOf('-c:v')+2),['-c:v','copy'])
  assert.ok(!hls.includes('copy'))
  for (const args of [mp4,hls]) {
    assert.ok(args.includes('0:a') && args.includes('0:v'))
    assert.ok(!args.includes('-c:a'))
  }
})

test('import estimates wait for samples and never report completion before publication',()=>{
  assert.equal(conversionProgress(5,1,0,0).remaining,undefined)
  assert.deepEqual(conversionProgress(25,30,0,0),{percent:25,completed:0,remaining:90,average:120})
  assert.equal(conversionProgress(50,60,2,200).average,100)
  assert.equal(conversionProgress(100,120,0,0).percent,99)
})

const local=resolve('.local-bin/ffmpeg.exe')
const ffmpeg=existsSync(local)?local:'ffmpeg'
const skip=spawnSync(ffmpeg,['-version']).status!==0 && 'FFmpeg отсутствует'

test('FFmpeg reports intermediate positions before finishing', {skip,timeout:10000},async()=>{
  const positions:number[]=[]
  await runWithProgress(['-re','-f','lavfi','-i','color=size=64x64:duration=1.5','-f','null','-'],seconds=>positions.push(seconds))
  assert.ok(positions.some(t=>t>0 && t<1.4))
  assert.ok(positions.at(-1)!>=1.4)
})

test('MKV queue skips a broken file and publishes audio and ASS subtitles with attached fonts',
  {skip,timeout:30000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sofatv-convert-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,'Demo.S01E02.mkv')
  const bad=join(dir,'Demo.S01E01.mkv')
  await writeFile(bad,'broken')
  await writeFile(join(dir,'text.srt'),'1\n00:00:00,000 --> 00:00:01,000\nHello\n')
  const font=join(dir,'sample.ttf')
  await writeFile(font,'font attachment fixture')
  const chapters=join(dir,'chapters.txt')
  await writeFile(chapters,';FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=1000\ntitle=Intro\n')
  execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','color=size=160x90:duration=2',
    '-f','lavfi','-i','sine=duration=2','-i',join(dir,'text.srt'),
    '-f','ffmetadata','-i',chapters,'-map_chapters','3',
    '-map','0:v','-map','1:a','-map','1:a','-map','2:s','-map','2:s','-map','2:s',
    '-c:v','libx264','-c:a','aac','-c:s','ass',
    '-attach',font,'-metadata:s:t:0','mimetype=application/x-truetype-font',
    '-attach',font,'-metadata:s:t:1','mimetype=font/otf','-metadata:s:t:1','filename=other.otf',
    '-attach',font,'-metadata:s:t:2','mimetype=font/ttf','-metadata:s:t:2','filename=sample.ttf',
    '-metadata:s:s:1','language=rus','-metadata:s:s:2','language=eng',
    '-metadata:s:a:0','title=LF','-metadata:s:a:1','title=Jap','-metadata:s:s:0','language=rus',file])
  await assert.rejects(convert(file,()=>0,()=>{}),/Недостаточно места/)
  assert.ok(existsSync(file))
  await copyFile(file,join(dir,'Demo.S01E03.mkv'))
  const app=createApp(dir)
  await app.ready()
  assert.equal(app.prepareUpdate(),false,'MKV import holds server updates')
  const percents:number[]=[]
  const transitions:(number|undefined)[]=[]
  t.after(async()=>{for(const socket of app.websocketServer.clients) socket.terminate();await app.close()})
  const state=await new Promise<Snapshot>((res,rej)=>{
    const timer=setTimeout(()=>rej(Error('No conversion result')),12000)
    app.injectWS('/room',{headers:{host:'localhost'}},{onInit:ws=>ws.on('message',raw=>{
      const snap:Snapshot=JSON.parse(String(raw))
      const current=snap.movies.find(m=>m.title==='Demo.S01E02')
      if (current?.conversion) percents.push(current.conversion.percent)
      const error=snap.movies.find(m=>m.title==='Demo.S01E02')?.problem
      if(error) { clearTimeout(timer); rej(Error(error)); return }
      const ready=snap.movies.filter(m=>m.stream).length
      if (ready===1) transitions.push(snap.movies.find(m=>m.conversion)?.conversion?.completed)
      if(ready===2 && snap.movies.some(m=>m.problem)) {
        clearTimeout(timer)
        res(snap)
      }
    })}).catch(rej)
  })
  assert.equal(state.movies.length,3)
  assert.ok(transitions.length>0 && transitions.every(n=>n===1),'queue counter lost between episodes')
  assert.ok(percents.some(p=>p>0 && p<100),'no conversion progress over WebSocket')
  assert.deepEqual(percents,[...percents].sort((a,b)=>a-b))
  assert.ok(state.movies.every(m=>!m.conversion))
  assert.equal(await readFile(bad,'utf8'),'broken')
  assert.equal(existsSync(file),false)
  const movie=state.movies.find(m=>m.stream)!
  assert.deepEqual(movie.subtitles?.sort(),['en','ru','ru.2'])
  const get=async(path:string)=>(await app.inject('/video/'+movie.id+path)).body
  assert.match(await get('/subtitles/ru'),/Hello/)
  assert.equal((await get('/stream/master.m3u8')).match(/TYPE=AUDIO/g)?.length,2)
})

test('MP4 previews serve one small JPEG, revalidate and follow file changes',{skip,timeout:20000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sofatv-preview-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,'film.mp4')
  function make(color:string,seconds:number) {
    execFileSync(ffmpeg,['-v','error','-y','-f','lavfi','-i',`color=${color}:size=960x540:duration=${seconds}`,'-c:v','libx264',file])
  }
  make('red',1)
  const app=createApp(dir)
  await app.ready()
  let first!:Promise<Snapshot>
  const socket=await app.injectWS('/room?room=main',{headers:{host:'localhost'}},{onInit:ws=>{
    first=new Promise(resolve=>ws.once('message',raw=>resolve(JSON.parse(String(raw)))))
  }})
  t.after(async()=>{socket.terminate();await app.close()})
  const id=(await first).movies[0].id
  assert.ok(id)
  const url='/video/'+id+'/preview'
  assert.equal((await app.inject('/video/missing/preview')).statusCode,404)
  const [a,b]=await Promise.all([app.inject(url),app.inject(url)])
  assert.equal(a.statusCode,200)
  assert.equal(a.headers['content-type'],'image/jpeg')
  assert.equal(a.rawPayload.readUInt16BE(),0xffd8)
  assert.ok(a.rawPayload.length<50000)
  assert.equal(Number(a.headers['x-video-duration']),1)
  assert.deepEqual(a.rawPayload,b.rawPayload)
  const headers={'if-none-match':String(a.headers.etag)}
  assert.equal((await app.inject({url,headers})).statusCode,304)
  make('blue',2)
  const changed=await app.inject({url,headers})
  assert.equal(changed.statusCode,200)
  assert.equal(Number(changed.headers['x-video-duration']),2)
  assert.notDeepEqual(a.rawPayload,changed.rawPayload)
  await rm(file)
  assert.equal((await app.inject(url)).statusCode,404)
})

test('non-font attachments prevent MKV removal',{skip},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sofatv-attachment-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,'film.mkv')
  const extra=join(dir,'notes.txt')
  await writeFile(extra,'notes')
  execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','color=size=160x90:duration=1',
    '-f','lavfi','-i','sine=duration=1','-attach',extra,'-metadata:s:t:0','mimetype=text/plain',file])
  await assert.rejects(convert(file,()=>Infinity,()=>{}),/вложение MKV/)
  assert.ok(existsSync(file))
  assert.ok(!existsSync(file+'.ready'))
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
