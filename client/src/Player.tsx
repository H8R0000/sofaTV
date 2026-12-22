import { useRef, useEffect, useState } from 'react'
import { Pause, Play, Volume2, VolumeX, RotateCcw, RotateCw, RefreshCw, Download, FolderOpen } from 'lucide-react'
import { FullscreenButton } from './FullscreenButton'
import { positionAt, type Playback, type Command, type Movie, type BufferCommand } from '../../shared/playback.ts'
import { syncPlayer, htmlPlayer, adjustMp4Rate, bufferedAhead, matchesCopy, type VideoPlayer } from '../../shared/player.ts'

function time(value: number) {
  const seconds = Math.floor(value)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
}

type Controls = {preparing:string|null,state: Playback, send: (cmd: Command | BufferCommand) => void, volumeRef: {current: number}}

export function Player({movie,...controls}:Controls & {movie:Movie}) {
  const remote='/video/'+movie.id
  const [copy,setCopy]=useState('')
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
    <Screen key={copy || remote} src={copy || remote} {...controls}/>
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

function Screen({src, state, send, volumeRef,preparing}:Controls & {src:string}) {
  const video = useRef<HTMLVideoElement>(null)
  const adapter = useRef<VideoPlayer | null>(null)
  const [duration, setDuration] = useState(0)
  const [current, setCurrent] = useState(0)
  const [drag,setDrag] = useState<number|null>(null)
  const [volume, setVolume] = useState(volumeRef.current)
  const [blocked, setBlocked] = useState(false)
  const [failed, setFailed] = useState(false)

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
      if (el.seeking || el.error) return
      const end=Math.min(duration,el.currentTime+5)
      if (!src.startsWith('blob:') && el.currentTime+bufferedAhead(el.buffered,el.currentTime)<end-0.05) return
      window.clearInterval(timer)
      send({type:'ready',token:preparing})
    }
    const timer=window.setInterval(check,200)
    check()
    return ()=>window.clearInterval(timer)
  },[preparing,duration,src])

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
  return <div className="screen">
    <video src={src} playsInline preload="auto" ref={video} onError={() => setFailed(true)}
      onWaiting={e=>{e.currentTarget.playbackRate=1}}
      onLoadedMetadata={e => { e.currentTarget.volume = volumeRef.current; setDuration(e.currentTarget.duration) }}
      onTimeUpdate={e => setCurrent(e.currentTarget.currentTime)}
      onEnded={() => { if (state.playing) send({type:'pause'}) }}
      onClick={() => duration && toggle()}/>
    {failed ? <p className="notice">Не удалось открыть MP4. Проверьте кодеки файла и попробуйте H.264 / AAC.</p>
      : blocked && <button className="notice primary" onClick={toggle}>Включить просмотр</button>}
    {preparing && !failed && <button className="notice primary" onClick={toggle}>Подготовка видео · Отмена</button>}
    <div className="controls">
      <input aria-label="Позиция" type="range" min="0" max={duration} step="0.1" value={drag ?? current}
        onChange={e => setDrag(Number(e.target.value))}
        onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerUp={e=>{seek(Number(e.currentTarget.value));setDrag(null)}}
        onPointerCancel={()=>setDrag(null)}
        onKeyUp={()=>{if(drag!==null) seek(drag);setDrag(null)}}
        onBlur={()=>setDrag(null)}/>
      <div className="row">
        <button title="Назад на 10 секунд" onClick={() => seek(current-10)}><RotateCcw/></button>
        <button title="Пуск или пауза" disabled={!duration && !preparing} onClick={toggle}>
          {(state.playing || preparing) && !blocked ? <Pause fill="currentColor"/> : <Play fill="currentColor"/>}
        </button>
        <button title="Вперёд на 10 секунд" onClick={() => seek(current+10)}><RotateCw/></button>
        <time>{time(drag ?? current)} / {time(duration)}</time>
        <button title="Синхронизировать с комнатой" disabled={!duration} onClick={()=>{
          void syncPlayer(adapter.current!,state,Date.now(),true).catch(()=>setBlocked(true))
        }}><RefreshCw/></button>
        <button title="Звук" onClick={() => sound(volume ? 0 : 1)}>{volume ? <Volume2/> : <VolumeX/>}</button>
        <input aria-label="Громкость" type="range" min="0" max="1" step=".01" value={volume}
          onChange={e => sound(Number(e.target.value))}/>
        <FullscreenButton/>
      </div>
    </div>
  </div>
}
