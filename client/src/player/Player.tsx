import { useRef, useEffect, useState, type ReactNode } from 'react'
import { PlayerSettings } from './PlayerSettings'
import { useShortcuts } from './useShortcuts'
import { usePlaybackCue } from './usePlaybackCue'
import { Timeline } from './Timeline'
import { useVideoSource } from './useVideoSource'
import { Pause, Play, Volume2, VolumeX, RotateCcw, RotateCw, Download, FolderOpen } from 'lucide-react'
import { FullscreenButton } from './FullscreenButton'
import { MiniButton } from './MiniButton'
import { videoClicks } from './fullscreen.ts'
import { positionAt, type Playback, type Command, type Movie, type BufferCommand, type SubtitleCode } from '../../../shared/playback.ts'
import { syncPlayer, htmlPlayer, adjustMp4Rate, adjustVolume, matchesCopy, type VideoPlayer } from './playbackControl.ts'

const subtitleNames:Record<SubtitleCode,string>={ru:'Русские','ru.forced':'Русские · форсированные',en:'English'}
function subtitleName(code:string) {
  const [lang,...rest]=code.split('.')
  const names:Record<string,string>={...subtitleNames,ja:'Японские',und:'Субтитры'}
  return [names[lang] || lang.toUpperCase(),...rest.map(s=>s==='forced'?'форсированные':s)].join(' · ')
}
const audioNames:Record<string,string>={Japanese:'Японский',English:'Английский'}

function time(value: number) {
  const seconds = Math.floor(value)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
}

type Controls = {preparing:string|null,state: Playback, send: (cmd: Command | BufferCommand) => void, volumeRef: {current: number}}

export function Player({movie,children,...controls}:Controls & {movie:Movie,children:ReactNode}) {
  const remote='/video/'+movie.id
  const [copy,setCopy]=useState('')
  const [subtitle,setSubtitle]=useState<SubtitleCode|''>('')
  const [error,setError]=useState('')
  const picker=useRef<HTMLInputElement>(null)
  const check=useRef<AbortController | null>(null)
  useEffect(()=>()=>{check.current?.abort()},[])
  useEffect(()=>()=>{if(copy) URL.revokeObjectURL(copy)},[copy])
  async function openCopy(file:File) {
    setError('')
    check.current?.abort()
    const request=check.current=new AbortController()
    try {
      const matches=await matchesCopy(file,movie.bytes ?? 0,range=>
        fetch(remote,{headers:{Range:range},signal:request.signal}))
      if (request.signal.aborted) return
      if (!matches) return setError('Файл не совпадает с фильмом')
      setCopy(URL.createObjectURL(file))
    } catch {
      if (!request.signal.aborted) setError('Не удалось проверить файл')
    }
  }
  return <Screen key={copy || remote} src={copy || remote} movie={movie} error={error}
      subtitle={subtitle && movie.subtitles?.includes(subtitle) ? subtitle : ''}
      setSubtitle={setSubtitle} {...controls}>
      {copy ? <>
        <span>Локальная копия</span>
        <button onClick={()=>setCopy('')}>Смотреть с сервера</button>
      </> : <>
        <a href={remote} download={movie.title+'.mp4'}><Download size={18}/>Скачать</a>
        <button onClick={()=>picker.current?.click()}><FolderOpen size={18}/>Открыть копию</button>
        <input hidden ref={picker} type="file" accept=".mp4" onChange={e=>{
          const file=e.target.files?.[0]
          if (file) void openCopy(file)
          e.target.value=''
        }}/>
      </>}
      {children}
  </Screen>
}

function Screen({src,state,send,volumeRef,preparing,movie,subtitle,setSubtitle,children,error}:Controls & {
  children:ReactNode,error:string
  src:string,movie:Movie,subtitle:SubtitleCode|'',setSubtitle:(code:SubtitleCode|'')=>void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const cue=usePlaybackCue()
  const [clicks]=useState(videoClicks)
  useEffect(()=>clicks.cancel,[clicks,state.revision,preparing])
  const adapter = useRef<VideoPlayer | null>(null)
  const [drag,setDrag] = useState<number|null>(null)
  const [volume, setVolume] = useState(volumeRef.current)
  const [blocked, setBlocked] = useState(false)
  const [trackError,setTrackError]=useState(false)
  const [waiting,setWaiting]=useState(false)
  const [readyToken,setReadyToken]=useState('')
  const source = useVideoSource(video, src, !!movie.stream, state, volumeRef)
  const {current, duration, failed, fallback, tracks, audio, segments} = source

  useEffect(() => {
    const el = video.current!
    let stale = false
    const player = adapter.current ??= htmlPlayer(el)
    if (!duration) return
    el.playbackRate=1
    setBlocked(false)
    const explicit = state.action==='seek' || (el.paused && Math.abs(positionAt(state,Date.now())-el.currentTime)>0.25)
    void syncPlayer(player, state, Date.now(), explicit).catch(error => {
      if (!stale && error.name!=='AbortError') setBlocked(true)
    })
    return () => { stale = true }
  }, [state, duration])

  useEffect(()=>{
    setDrag(null)
    const el=video.current!
    el.playbackRate=1
    if (!state.playing) return
    const timer=window.setInterval(()=>adjustMp4Rate(el,positionAt(state,Date.now())),2000)
    return ()=>clearInterval(timer)
  },[state])

  useEffect(()=>{
    if (!preparing || !duration) return
    const el=video.current!
    const check=()=>{
      if (!source.canStart(el)) return
      window.clearInterval(timer)
      setReadyToken(preparing)
      send({type:'ready',token:preparing})
    }
    const timer=window.setInterval(check,200)
    check()
    return ()=>window.clearInterval(timer)
  },[preparing,duration])

  function seek(position:number,from?:number) {
    const target=Math.max(0,Math.min(position,duration))
    if (from!==undefined) cue.jump(from,target)
    send({type:'seek',position:target})
  }
  function toggle() {
    cue.show((state.playing || preparing) && !blocked?'pause':'play')
    if (preparing) return send({type:'pause'})
    if (blocked) {
      setBlocked(false)
      void syncPlayer(adapter.current!, state, Date.now(), true).catch(() => setBlocked(true))
    } else if (current >= duration) {
      seek(0)
      send({type:'prepare'})
    } else send({type:state.playing ? 'pause' : 'prepare'})
  }
  function sound(value: number) {
    volumeRef.current = value
    video.current!.volume = value
    setVolume(value)
  }
  useShortcuts(current,duration,seek,toggle,delta=>sound(adjustVolume(volumeRef.current,delta)))
  const shown=drag ?? current
  return <div className="screen mp4">
    <div className="picture">
      <video {...source.videoProps} playsInline preload="auto" ref={video}
        onWaiting={e=>{e.currentTarget.playbackRate=1;setWaiting(!e.currentTarget.paused)}}
        onPlaying={()=>setWaiting(false)} onPause={()=>setWaiting(false)}
        onEnded={() => { if (state.playing) send({type:'pause'}) }}
        onClick={() => duration && clicks.single(toggle)}
        onDoubleClick={event=>void clicks.double(event.currentTarget).catch(()=>{})}>
        {subtitle && <track key={subtitle} kind="subtitles" label={subtitleName(subtitle)}
          srcLang={subtitle.split('.')[0]} src={'/video/'+movie.id+'/subtitles/'+subtitle}
          ref={el=>{if (el) el.track.mode='showing'}}
          onError={()=>setTrackError(true)}/>}
      </video>
      {cue.indicator}
    </div>
    {failed ? <p className="notice">Не удалось открыть MP4. Проверьте кодеки файла и попробуйте H.264 / AAC.</p>
      : blocked && <button className="notice primary" onClick={toggle}>Включить просмотр</button>}
    {preparing && !failed && <button className="notice primary" onClick={toggle}>
      {readyToken===preparing ? 'Ожидание участников' : 'Подготовка видео'} · Отмена
    </button>}
    {waiting && state.playing && !preparing && !failed && !blocked &&
      <span className="notice buffering" role="status">Буферизация…</span>}
    <div className="controls">
      <Timeline segments={segments} duration={duration} shown={shown} label={time(shown)}
        drag={drag} setDrag={setDrag} seek={seek}/>
      <div className="row">
        <div className="transport">
        <button title="Назад на 10 секунд" disabled={!duration} onClick={() => seek(current-10,current)}><RotateCcw/></button>
        <button title="Пуск или пауза" disabled={!duration && !preparing} onClick={toggle}>
          {(state.playing || preparing) && !blocked ? <Pause fill="currentColor"/> : <Play fill="currentColor"/>}
        </button>
        <button title="Вперёд на 10 секунд" disabled={!duration} onClick={() => seek(current+10,current)}><RotateCw/></button>
        </div>
        <time>{time(shown)} / {time(duration)}</time>
        <div className="preferences">
        {!!movie.subtitles?.length && <label className={subtitle ? 'subtitles active' : 'subtitles'} title={subtitle ? subtitleName(subtitle) : 'Субтитры'}>
          <span aria-hidden="true">CC</span>
          <select aria-label="Субтитры" value={subtitle} onChange={e=>{
            setTrackError(false)
            setSubtitle(movie.subtitles?.find(code=>code===e.target.value) ?? '')
          }}>
            <option value="">Выкл.</option>
            {movie.subtitles.map(code=><option key={code} value={code}>{subtitleName(code)}</option>)}
          </select>
        </label>}
        <button title="Звук" onClick={() => sound(volume ? 0 : 1)}>{volume ? <Volume2/> : <VolumeX/>}</button>
        <input data-volume aria-label="Громкость" type="range" min="0" max="1" step=".01" value={volume}
          onChange={e => sound(Number(e.target.value))}/>
        <PlayerSettings ready={!!duration} sync={()=>{
          void syncPlayer(adapter.current!,state,Date.now(),true).catch(()=>setBlocked(true))
        }}>
          {tracks.length>1 && <label>Озвучки
            <select value={audio} onChange={e=>source.selectAudio(Number(e.target.value))}>
              {tracks.map((name,i)=><option key={i} value={i}>{audioNames[name] ?? name}</option>)}
            </select>
          </label>}
          {children}
        </PlayerSettings>
        <MiniButton video={video}/>
        <FullscreenButton/>
        </div>
      </div>
      {fallback && movie.stream && <small>Прямой MP4 · только встроенная озвучка</small>}
      {trackError && subtitle && <small role="alert">Не удалось загрузить субтитры</small>}
      {error && <small role="alert">{error}</small>}
    </div>
  </div>
}
