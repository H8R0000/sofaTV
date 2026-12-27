import { useEffect, useRef, useState } from 'react'
import { Play, Pause, RotateCcw, RotateCw } from 'lucide-react'
import { PlayerSettings } from './PlayerSettings'
import { useShortcuts } from './useShortcuts'
import { usePlaybackCue } from './usePlaybackCue'
import { FullscreenButton } from './FullscreenButton'
import { MiniButton } from './MiniButton'
import { type Command, type Playback } from '../../../shared/playback.ts'
import { origin } from '../../../shared/sources.ts'
import { rutubePlayer, readEvent } from './rutube.ts'
import { syncPlayer } from './playbackControl.ts'

function clock(seconds:number) {
  return Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0')
}

export function RutubePlayer({videoId,state,send,children}: {
  children:React.ReactNode
  videoId:string, state:Playback, send:(command:Command | {type:'title',title:string})=>void
}) {
  const iframe = useRef<HTMLIFrameElement>(null)
  const cue=usePlaybackCue()
  const [player] = useState(() => rutubePlayer(message => {
    console.info('[SofaTV → RUTUBE]',message.type,message.data)
    iframe.current?.contentWindow?.postMessage(JSON.stringify(message),origin)
  }))
  const [status,setStatus] = useState('Загрузка RUTUBE…')
  const [current,setCurrent] = useState(0)
  const [duration,setDuration] = useState(0)
  const [drag,setDrag] = useState<number | null>(null)
  const [ready,setReady] = useState(false)
  const [isPlaying,setPlaying] = useState(false)
  const last = useRef({state,send})
  const pending = useRef<boolean | null>(null)

  useEffect(() => { last.current = {state,send} })
  useEffect(() => {
    const timeout = window.setTimeout(() => {
      if (!player.isReady() && !player.inAd()) setStatus('RUTUBE не отвечает')
    },12000)
    function receive(event: MessageEvent) {
      if (event.source !== iframe.current?.contentWindow) return
      const msg = readEvent(event.origin,event.data)
      if (!msg) return
      const {type,data} = msg
      if ((type === 'player:playOptionsLoaded' || type === 'player:playOptionLoaded') && typeof data.title === 'string') {
        last.current.send({type:'title',title:data.title.slice(0,140)})
      }
      const wasReady = player.isReady()
      const playing = player.update(type,data)
      if (type === 'player:changeState') {
        setPlaying(player.isPlaying())
        console.info('[RUTUBE → SofaTV]',data.state ?? data.status,player.getCurrentTime())
      }
      if (type === 'player:error') {
        clearTimeout(timeout)
        setReady(false)
        setStatus('Видео недоступно')
        return
      }
      if (player.inAd()) {
        setReady(false)
        setStatus('Реклама')
        return
      }
      if (!wasReady && player.isReady()) {
        clearTimeout(timeout)
        setReady(player.isReady())
        setStatus('')
      }
      if (!player.isReady()) return
      if (Number.isFinite(player.getDuration())) setDuration(player.getDuration())
      if (type === 'player:currentTime') setCurrent(player.getCurrentTime())
      const room = last.current
      if (type === 'player:playComplete' && room.state.playing) room.send({type:'pause'})
      if (playing !== undefined) {
        if (playing === room.state.playing) {
          pending.current = null
          setStatus('')
        } else if (pending.current === null) {
          room.send({type:playing ? 'play' : 'pause'})
        }
      }
    }
    window.addEventListener('message',receive)
    return () => { window.removeEventListener('message',receive); clearTimeout(timeout) }
  },[player])

  function align(explicit:boolean) {
    pending.current = state.playing !== player.isPlaying() || state.action === 'pause' || state.action === 'play'
      ? state.playing : null
    void syncPlayer(player,state,Date.now(),explicit)
  }
  useEffect(() => {
    if (!ready) return
    console.info('[SofaTV · комната]',state.revision,state.action,state.position)
    setStatus('')
    if (player.takeLocalCommand(state)) {
      pending.current = state.playing === player.isPlaying() ? null : state.playing
    } else {
      align(state.action === 'seek' || (!player.isPlaying() && state.position > 0))
    }
    // RUTUBE can announce readiness before the media accepts a seek.
    const retry = window.setTimeout(() => {
      if (!player.isReady()) return
      if (state.playing !== player.isPlaying() || state.action === 'seek' || !state.playing) {
        void syncPlayer(player,state,Date.now(),state.action === 'seek' ? 'retry' : false)
      }
    },1400)
    const confirm = window.setTimeout(() => {
      pending.current = null
      if (state.playing && !player.isPlaying()) setStatus('Нажмите ▶ в RUTUBE')
      if (!state.playing && player.isPlaying()) setStatus('Пауза не сработала')
    },3200)
    const timer = window.setInterval(() => {
      if (!player.isReady()) return
      if (!state.playing || player.isPlaying()) void syncPlayer(player,state,Date.now())
    },2000)
    return () => {clearInterval(timer); clearTimeout(retry); clearTimeout(confirm)}
  },[player,state,ready])

  function control(command:Command) {
    console.info('[SofaTV · панель]',command.type)
    player.control(command,send)
  }
  function seek(position:number,from?:number) {
    const target=Math.max(0,Math.min(position,duration || Infinity))
    if (from!==undefined) cue.jump(from,target)
    control({type:'seek',position:target})
  }
  function toggle() {
    const type=player.isPlaying()?'pause':'play'
    cue.show(type)
    control({type})
  }
  useShortcuts(current,ready ? duration : 0,seek,toggle,player.changeVolume)
  return <div className="screen rutube">
    <div className="picture">
      <iframe ref={iframe} title="RUTUBE" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen
        src={origin + '/play/embed/' + videoId + '/?getPlayOptions=duration,title'}/>
      {cue.indicator}
    </div>
    <div className="controls">
      {status && <small role="status">{status}</small>}
      <input data-timeline type="range" min="0" max={duration} step="0.1" value={drag ?? current}
        aria-label="Общая позиция" disabled={!duration || !ready}
        onChange={e => setDrag(Number(e.target.value))}
        onPointerUp={e => {seek(Number(e.currentTarget.value));setDrag(null)}}
        onPointerCancel={() => setDrag(null)}
        onKeyUp={e => {if (drag !== null) seek(Number(e.currentTarget.value));setDrag(null)}}/>
      <div className="row">
        <button disabled={!ready} title="Назад на 10 секунд" onClick={()=>seek(current-10,current)}><RotateCcw/></button>
        <button disabled={!ready} title="Общий пуск или пауза" onClick={toggle}>
          {isPlaying ? <Pause/> : <Play/>}
        </button>
        <button disabled={!ready} title="Вперёд на 10 секунд" onClick={()=>seek(current+10,current)}><RotateCw/></button>
        <time>{clock(drag ?? current)} / {duration ? clock(duration) : '–:–'}</time>
        <PlayerSettings ready={ready} sync={()=>align(true)}>{children}</PlayerSettings>
        <MiniButton/>
        <FullscreenButton/>
      </div>
    </div>
  </div>
}
