import { useRef, useEffect, useState } from 'react'
import type Hls from 'hls.js'
import { Pause, Play, Volume2, VolumeX, RotateCcw, RotateCw, RefreshCw, Download, FolderOpen } from 'lucide-react'
import { FullscreenButton } from './FullscreenButton'
import { positionAt, type Playback, type Command, type Movie, type BufferCommand, type SubtitleCode } from '../../shared/playback.ts'
import { syncPlayer, htmlPlayer, adjustMp4Rate, bufferedAhead, bufferSegments, readyToStart, matchesCopy, type VideoPlayer } from '../../shared/player.ts'

const subtitleNames:Record<SubtitleCode,string>={ru:'Русские','ru.forced':'Русские · форсированные',en:'English'}
const audioNames:Record<string,string>={Japanese:'Японский',English:'Английский'}

function time(value: number) {
  const seconds = Math.floor(value)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
}

type Controls = {preparing:string|null,state: Playback, send: (cmd: Command | BufferCommand) => void, volumeRef: {current: number}}

export function Player({movie,...controls}:Controls & {movie:Movie}) {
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
  return <>
    <Screen key={copy || remote} src={copy || remote} movie={movie}
      subtitle={subtitle && movie.subtitles?.includes(subtitle) ? subtitle : ''}
      setSubtitle={setSubtitle} {...controls}/>
    <div className="actions">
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
      {error && <span role="alert">{error}</span>}
    </div>
  </>
}

function Screen({src,state,send,volumeRef,preparing,movie,subtitle,setSubtitle}:Controls & {
  src:string,movie:Movie,subtitle:SubtitleCode|'',setSubtitle:(code:SubtitleCode|'')=>void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const adapter = useRef<VideoPlayer | null>(null)
  const [duration, setDuration] = useState(0)
  const [current, setCurrent] = useState(0)
  const [drag,setDrag] = useState<number|null>(null)
  const [volume, setVolume] = useState(volumeRef.current)
  const [blocked, setBlocked] = useState(false)
  const [failed, setFailed] = useState(false)
  const [trackError,setTrackError]=useState(false)
  const [waiting,setWaiting]=useState(false)
  const [readyToken,setReadyToken]=useState('')
  const [segments,setSegments]=useState<ReturnType<typeof bufferSegments>>([])
  const [ahead,setAhead]=useState(0)
  const local=src.startsWith('blob:')
  const stream=!!movie.stream && !local
  const engine=useRef<Hls|null>(null)
  const [tracks,setTracks]=useState<string[]>([])
  const [audio,setAudio]=useState(0)
  const [fallback,setFallback]=useState(false)

  function updateBuffer(el:HTMLVideoElement) {
    const ranges=el.buffered
    setSegments(bufferSegments(ranges,el.duration))
    setAhead(Math.floor(bufferedAhead(ranges,el.currentTime)))
  }

  useEffect(()=>{
    if (!stream) return
    const el=video.current!
    let disposed=false
    function detach() {
      engine.current?.destroy()
      engine.current=null
    }
    function direct() {
      if (disposed) return
      detach()
      setTracks([])
      setFailed(false)
      setDuration(0)
      setFallback(true)
      el.src=src
    }
    void import('hls.js').then(({default:Hls})=>{
      if (disposed) return
      if (!Hls.isSupported()) return direct()
      const hls=engine.current=new Hls({
        maxBufferLength:120,maxMaxBufferLength:120,backBufferLength:30,
        startPosition:positionAt(state,Date.now()),enableWebVTT:false
      })
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED,(_,data)=>setTracks(data.audioTracks.map(t=>t.name)))
      hls.on(Hls.Events.AUDIO_TRACK_SWITCHING,(_,data)=>setAudio(data.id))
      hls.on(Hls.Events.FRAG_BUFFERED,()=>updateBuffer(el))
      hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal) direct()})
      hls.attachMedia(el)
      hls.loadSource(src+'/stream/master.m3u8')
    }).catch(direct)
    return ()=>{disposed=true;detach()}
  },[stream,src])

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
      if (el.error || !readyToStart(bufferedAhead(el.buffered,el.currentTime),duration-el.currentTime,local,el.seeking)) return
      window.clearInterval(timer)
      setReadyToken(preparing)
      send({type:'ready',token:preparing})
    }
    const timer=window.setInterval(check,200)
    check()
    return ()=>window.clearInterval(timer)
  },[preparing,duration,local])

  function seek(position: number) {
    send({type:'seek', position:Math.max(0, Math.min(position, duration))})
  }
  function toggle() {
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
  const shown=drag ?? current
  const reserve=local ? 'Локальная копия' : 'Загружено вперёд: '+ahead+' с'
  return <div className="screen mp4">
    <video src={stream ? undefined : src} playsInline preload="auto" ref={video} onError={e => {if (e.target===e.currentTarget) setFailed(true)}}
      onWaiting={e=>{e.currentTarget.playbackRate=1;setWaiting(!e.currentTarget.paused)}}
      onPlaying={()=>setWaiting(false)} onPause={()=>setWaiting(false)}
      onLoadedMetadata={e => {
        const el=e.currentTarget
        el.volume=volumeRef.current
        if (Number.isFinite(el.duration)) setDuration(el.duration)
        updateBuffer(el)
      }}
      onDurationChange={e=>{
        const el=e.currentTarget
        if (el.readyState && Number.isFinite(el.duration)) setDuration(el.duration)
      }}
      onProgress={e=>updateBuffer(e.currentTarget)}
      onSeeked={e=>updateBuffer(e.currentTarget)}
      onTimeUpdate={e => {setCurrent(e.currentTarget.currentTime);updateBuffer(e.currentTarget)}}
      onEnded={() => { if (state.playing) send({type:'pause'}) }}
      onClick={() => duration && toggle()}>
      {subtitle && <track key={subtitle} kind="subtitles" label={subtitleNames[subtitle]}
        srcLang={subtitle.split('.')[0]} src={'/video/'+movie.id+'/subtitles/'+subtitle}
        ref={el=>{if (el) el.track.mode='showing'}}
        onError={()=>setTrackError(true)}/>}
    </video>
    {failed ? <p className="notice">Не удалось открыть MP4. Проверьте кодеки файла и попробуйте H.264 / AAC.</p>
      : blocked && <button className="notice primary" onClick={toggle}>Включить просмотр</button>}
    {preparing && !failed && <button className="notice primary" onClick={toggle}>
      {readyToken===preparing ? 'Ожидание участников' : 'Подготовка видео'} · Отмена
    </button>}
    {waiting && state.playing && !preparing && !failed && !blocked &&
      <span className="notice buffering" role="status">Буферизация…</span>}
    <div className="controls">
      <div className="timeline" title={reserve}>
        <div className="rail" aria-hidden="true">
          {segments.map(({left,width},i)=><span key={i} style={{left:left+'%',width:width+'%'}}/>)}
          <span className="played" style={{width:(duration ? 100*shown/duration : 0)+'%'}}/>
        </div>
        <input aria-label="Позиция" aria-valuetext={time(shown)+'. '+reserve} type="range" min="0" max={duration} step="0.1" value={shown}
          onChange={e => setDrag(Number(e.target.value))}
          onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerUp={e=>{seek(Number(e.currentTarget.value));setDrag(null)}}
          onPointerCancel={()=>setDrag(null)}
          onKeyUp={()=>{if(drag!==null) seek(drag);setDrag(null)}}
          onBlur={()=>setDrag(null)}/>
      </div>
      <div className="row">
        <div className="transport">
        <button title="Назад на 10 секунд" onClick={() => seek(current-10)}><RotateCcw/></button>
        <button title="Пуск или пауза" disabled={!duration && !preparing} onClick={toggle}>
          {(state.playing || preparing) && !blocked ? <Pause fill="currentColor"/> : <Play fill="currentColor"/>}
        </button>
        <button title="Вперёд на 10 секунд" onClick={() => seek(current+10)}><RotateCw/></button>
        <button title="Синхронизировать с комнатой" disabled={!duration} onClick={()=>{
          void syncPlayer(adapter.current!,state,Date.now(),true).catch(()=>setBlocked(true))
        }}><RefreshCw/></button>
        </div>
        <time>{time(shown)} / {time(duration)}
          {!local && <span className="reserve" title={reserve}>+{ahead} с</span>}
        </time>
        <div className="preferences">
        {tracks.length>1 && <select className="dubbing" aria-label="Озвучка" title="Озвучка" value={audio}
          onChange={e=>{if (engine.current) engine.current.audioTrack=Number(e.target.value)}}>
          {tracks.map((name,i)=><option key={i} value={i}>{audioNames[name] ?? name}</option>)}
        </select>}
        {!!movie.subtitles?.length && <label className={subtitle ? 'subtitles active' : 'subtitles'} title={subtitle ? subtitleNames[subtitle] : 'Субтитры'}>
          <span aria-hidden="true">CC</span>
          <select aria-label="Субтитры" value={subtitle} onChange={e=>{
            setTrackError(false)
            setSubtitle(movie.subtitles?.find(code=>code===e.target.value) ?? '')
          }}>
            <option value="">Выкл.</option>
            {movie.subtitles.map(code=><option key={code} value={code}>{subtitleNames[code]}</option>)}
          </select>
        </label>}
        <button title="Звук" onClick={() => sound(volume ? 0 : 1)}>{volume ? <Volume2/> : <VolumeX/>}</button>
        <input aria-label="Громкость" type="range" min="0" max="1" step=".01" value={volume}
          onChange={e => sound(Number(e.target.value))}/>
        <FullscreenButton/>
        </div>
      </div>
      {fallback && movie.stream && <small>Прямой MP4 · только встроенная озвучка</small>}
      {trackError && subtitle && <small role="alert">Не удалось загрузить субтитры</small>}
    </div>
  </div>
}
