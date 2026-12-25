import { createPortal } from 'react-dom'
import { Avatar } from '../app/Appearance'
import { useEffect, useMemo, useRef, useState, type Ref } from 'react'
import { MonitorUp, MonitorOff, ArrowLeft, Expand } from 'lucide-react'
import { MiniButton } from '../player/MiniButton'
import { FullscreenButton } from '../player/FullscreenButton'
import { toggleRoomFullscreen } from '../player/fullscreen.ts'
import { ScreenPlayer } from './ScreenPlayer'
import { useScreen } from './useScreen'
import { screenChannels, type ScreenChannels } from './screen.ts'
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, Volume2 } from 'lucide-react'
import { cameraLink } from './camera.ts'
import type { Snapshot } from '../../../shared/playback.ts'
import { callAction, callPing, signalBars, canJoinCall, roomPeople, callingElsewhere } from './room.ts'

export type Signal = {type:'signal',from:string,data:RTCSessionDescriptionInit}

function Camera({stream,self,back}:{stream:MediaStream,self:boolean,back?:()=>void}) {
  const ref=useRef<HTMLVideoElement>(null)
  useEffect(()=>{
    const el=ref.current!
    el.srcObject=stream
    return ()=>{el.srcObject=null}
  },[stream])
  const video=<video className={self?'camera mirror':'camera'} ref={ref} autoPlay muted playsInline
    onDoubleClick={back?e=>void toggleRoomFullscreen(e.currentTarget).catch(()=>{}):undefined}/>
  if (!back) return video
  return <section className="stage cameraStage">
    <div className="screen liveScreen">
      {video}
      <div className="controls"><div className="row">
        <button onClick={back}><ArrowLeft size={18}/>Назад</button>
        <MiniButton video={ref}/>
        <FullscreenButton/>
      </div></div>
    </div>
  </section>
}

function useSpeaking(stream:MediaStream|null,context:AudioContext|null) {
  const [speaking,setSpeaking]=useState(false)
  useEffect(()=>{
    if (!stream || !context) return
    const source=context.createMediaStreamSource(stream)
    const meter=context.createAnalyser()
    meter.fftSize=512
    source.connect(meter)
    const samples=new Uint8Array(meter.fftSize)
    const timer=setInterval(()=>{
      meter.getByteTimeDomainData(samples)
      setSpeaking(samples.some(v=>Math.abs(v-128)>6))
    },100)
    return ()=>{clearInterval(timer);source.disconnect();setSpeaking(false)}
  },[stream,context])
  return speaking
}

export function Voice({room,signal,send,roster,people,stage,joinButton}:{
  joinButton:Ref<HTMLButtonElement>
  stage:HTMLElement|null
  room:Snapshot,signal:Signal|null,send:(m:object)=>void,roster:HTMLElement|null,people:HTMLElement|null
}) {
  const [mic,setMic]=useState<MediaStream|null>(null)
  const [remote,setRemote]=useState<MediaStream|null>(null)
  const [busy,setBusy]=useState(false)
  const [connected,setConnected]=useState(false)
  const [muted,setMuted]=useState(false)
  const [ping,setPing]=useState<number|null>(null)
  const [volume,setVolume]=useState(1)
  const [error,setError]=useState('')
  const [blocked,setBlocked]=useState(false)
  const audio=useRef<HTMLAudioElement>(null)
  const context=useRef<AudioContext|null>(null)
  const peer=useRef<RTCPeerConnection|null>(null)
  const link=useRef<ReturnType<typeof cameraLink>|null>(null)
  const [camera,setCamera]=useState<MediaStream|null>(null)
  const [partnerCamera,setPartnerCamera]=useState<MediaStream|null>(null)
  const [focus,setFocus]=useState<MediaStream|null>(null)
  const layout=people?.closest('.roomLayout')
  useEffect(()=>{
    if (!people || (focus!==camera && focus!==partnerCamera)) setFocus(null)
  },[people,focus,camera,partnerCamera])
  const [requesting,setRequesting]=useState(false)
  const alive=useRef(true)
  const joined=room.voice.includes(room.self)
  const [channels,setChannels]=useState<ScreenChannels|null>(null)
  const local=room.presenter===room.self
  const screen=useScreen(joined && !!mic,local,!!room.presenter,channels,send,setError)
  const incoming=useMemo(()=>channels ? new MediaStream([
    channels.video.receiver.track,channels.audio.receiver.track
  ]) : null,[channels])
  const screenLabel=local?'Завершить показ':room.presenter?'Экран уже показывают':'Показать экран'
  const wasJoined=useRef(false)
  const other=joined ? room.voice.find(id=>id!==room.self) : undefined
  const caller=room.voice[0]===room.self
  const elsewhere=callingElsewhere(room)
  const action=callAction(room.voice.length,elsewhere)
  const available=useRef(false)
  available.current=!action.disabled

  useEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[])
  useEffect(()=>()=>{
    mic?.getTracks().forEach(t=>t.stop())
    if (mic) {void context.current?.close();context.current=null}
  },[mic])

  function leave(reason='') {
    screen.stop()
    send({type:'voice',enabled:false})
    setMic(null)
    setError(reason)
  }
  async function toggleCamera() {
    const active=link.current
    if (!active || requesting) return
    setError('')
    if (camera) {
      active.stop()
      setCamera(null)
      return
    }
    setRequesting(true)
    try {
      const stream=await navigator.mediaDevices.getUserMedia({
        video:{width:{ideal:640},height:{ideal:360},frameRate:{ideal:18,max:24}},audio:false
      })
      const track=stream.getVideoTracks()[0]
      if (!await active.start(track)) return
      track.onended=()=>{
        if (link.current!==active) return
        active.stop()
        setCamera(null)
      }
      setCamera(stream)
    } catch {
      if (link.current===active) setError('Не удалось включить камеру')
    } finally {
      if (link.current===active) setRequesting(false)
    }
  }
  async function join() {
    if (!navigator.mediaDevices?.getUserMedia) return setError('Для звонка нужен HTTPS')
    setBusy(true)
    setError('')
    const ctx=new AudioContext()
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
      if (!alive.current || !available.current) {
        stream.getTracks().forEach(t=>t.stop())
        void ctx.close()
        return
      }
      context.current=ctx
      stream.getAudioTracks()[0].onended=()=>leave('Микрофон отключён')
      setMic(stream)
      stream.getAudioTracks()[0].enabled=!muted
      send({type:'voice',enabled:true})
    } catch {
      void ctx.close()
      setError('Нет доступа к микрофону')
    } finally {setBusy(false)}
  }
  useEffect(()=>{
    if (wasJoined.current && !joined) setMic(null)
    wasJoined.current=joined
    if (mic && !joined && elsewhere) setMic(null)
    else if (mic && !joined && room.voice.length>=2) leave('В звонке уже двое')
  },[mic,joined,room.voice.length,elsewhere])

  useEffect(()=>{
    if (!mic || !other) return
    const pc=peer.current=new RTCPeerConnection()
    const fail=()=>{if(peer.current===pc) leave('Не удалось установить связь')}
    const timeout=setTimeout(fail,20000)
    pc.onconnectionstatechange=()=>{
      setConnected(pc.connectionState==='connected')
      if(pc.connectionState==='connected') {
        clearTimeout(timeout)
        setChannels(screenChannels(pc.getTransceivers()))
      }
      if(pc.connectionState==='failed') fail()
    }
    pc.ontrack=e=>{
      if(e.transceiver.sender===voiceSender) setRemote(new MediaStream([e.track]))
    }
    // Send a single description including all gathered candidates.
    pc.onicecandidate=e=>{
      if (!e.candidate && peer.current===pc)
        send({type:'signal',target:other,data:pc.localDescription})
    }
    const voiceSender=pc.addTrack(mic.getAudioTracks()[0],mic)
    const video=link.current=cameraLink(pc,caller,setPartnerCamera)
    if (caller) {
      pc.addTransceiver('video')
      pc.addTransceiver('audio')
      void pc.setLocalDescription().catch(fail)
    }
    return ()=>{
      clearTimeout(timeout)
      peer.current=null
      link.current=null
      video.close()
      pc.onconnectionstatechange=null
      pc.ontrack=null
      pc.close()
      setRequesting(false)
      setCamera(null)
      setPartnerCamera(null)
      setConnected(false)
      setRemote(null)
      setChannels(null)
    }
  },[mic,other,caller])

  useEffect(()=>{
    const pc=peer.current
    if (!pc || !signal || signal.from!==other || signal.data?.type!==(caller?'answer':'offer')) return
    void pc.setRemoteDescription(signal.data).then(()=>{
      if (!caller && peer.current===pc) {
        link.current?.prepareAnswer()
        const display=screenChannels(pc.getTransceivers())
        if (display) {
          display.video.direction='sendrecv'
          display.audio.direction='sendrecv'
        }
        return pc.setLocalDescription()
      }
    }).catch(()=>{if(peer.current===pc) leave('Ошибка звонка')})
  },[signal,other,caller,mic])

  useEffect(()=>{
    const el=audio.current!
    el.srcObject=remote
    setBlocked(false)
    if(remote) void el.play().catch(()=>{if(el.srcObject===remote) setBlocked(true)})
  },[remote])

  useEffect(()=>{
    const pc=peer.current
    if (!connected || !pc) return
    let active=true
    const measure=async()=>{
      const value=await pc.getStats().then(callPing).catch(()=>null)
      if (active) setPing(value)
    }
    void measure()
    const timer=setInterval(measure,3000)
    return ()=>{active=false;clearInterval(timer);setPing(null)}
  },[connected,other])

  const speaking=useSpeaking(mic,context.current)
  const partnerSpeaking=useSpeaking(remote,context.current)
  const roomCalls=room.presence ? roomPeople(room.presence).calls : room.voice
  const members=(panel:'menu'|'room')=><>
    {room.members.map((id,index)=>{
      if (!(panel==='room'?roomCalls:room.voice).includes(id)) return null
      const self=id===room.self
      const volumeId='volume-'+panel+'-'+id
      const adjustable=id===other
      const stream=self?camera:id===other?partnerCamera:null
      const talking=self?speaking:adjustable && partnerSpeaking
      return <div className={talking?'member talking':'member'} key={id}>
        <div className="memberLine">
        <button className="person" title={room.names[index]} aria-label={room.names[index]} disabled={!adjustable} popoverTarget={adjustable?volumeId:undefined}>
          {(!stream || panel==='menu') && <Avatar id={room.avatars?.[index]} name={room.names[index]}>
            <span className={talking?'level speaking':'level'}/>
          </Avatar>}
          <span className="personName" aria-current={self?'true':undefined}>{room.names[index]}</span>
          {self && muted ? <MicOff size={15}/> : panel==='room' && <Mic size={15} aria-label="В звонке"/>}
          {adjustable && <Volume2 size={15}/>}
        </button>
        </div>
        {adjustable && <div id={volumeId} popover="auto" className="audioOptions" onBeforeToggle={event=>{
          if (event.newState!=='open') return
          const panel=event.currentTarget
          const row=panel.previousElementSibling!.getBoundingClientRect()
          panel.style.setProperty('--row-right',row.right+'px')
          panel.style.top=row.bottom+100<window.innerHeight ? row.bottom+5+'px' : 'auto'
          panel.style.bottom=panel.style.top==='auto' ? window.innerHeight-row.top+5+'px' : 'auto'
        }}>
          <label>
            <span>Громкость <b>{Math.round(volume*100)}%</b></span>
            <input aria-label={'Громкость · '+room.names[index]} type="range" min="0" max="100"
              value={Math.round(volume*100)} onChange={e=>{
                const next=Number(e.target.value)/100
                audio.current!.volume=next
                setVolume(next)
              }}/>
          </label>
        </div>}
        {stream && panel==='room' && <button className="cameraTile" aria-pressed={focus===stream}
          title={focus===stream?'Назад':'На главный экран · '+room.names[index]}
          onClick={()=>setFocus(focus===stream?null:stream)}>
          <Camera stream={stream} self={self}/><Expand size={18}/>
        </button>}
        {stream && panel==='menu' && !people && <Camera stream={stream} self={self}/>}
      </div>
    })}
  </>
  const micLabel=muted?'Включить микрофон':'Выключить микрофон'
  const cameraLabel=!connected?'Камера доступна в звонке':camera?'Выключить камеру':'Включить камеру'
  const bars=signalBars(connected?ping:null)
  const status=bars?'Пинг до собеседника · '+ping+' мс':connected?'На связи':other?'Соединение':'В звонке один участник'
  return <>
    <audio ref={audio}/>
    {layout && focus && (focus===camera || focus===partnerCamera) &&
      createPortal(<Camera stream={focus} self={focus===camera} back={()=>setFocus(null)}/>,layout)}
    {stage && room.presenter && createPortal(<ScreenPlayer key={room.presenter}
      name={room.names[room.members.indexOf(room.presenter)]} local={local} joined={joined}
      stream={local?screen.capture:joined?incoming:null} stop={screen.stop}/>,stage)}
    {roster && createPortal(members('menu'),roster)}
    {people && createPortal(members('room'),people)}
    <div className="voice">
      <div className="callBar">
        {mic ? <span className="callSignal" role="img" aria-label={status} title={status}>
          {!!bars && <>
            <span className="signalBars" aria-hidden="true">
              {[1,2,3,4].map(n=><span key={n} className={n<=bars?'lit':''}/>)}
            </span>
            {ping} мс
          </>}
        </span> : <button ref={joinButton} className="joinCall" title={action.label}
          aria-label={action.label} disabled={!canJoinCall(room.voice,room.self,busy,elsewhere)} onClick={join}>
          <Phone size={16}/><span>{busy?'Подключение…':action.label}</span>
        </button>}
        <button title={micLabel} aria-label={micLabel} aria-pressed={!muted} disabled={busy} onClick={()=>{
          if(mic) mic.getAudioTracks()[0].enabled=muted
          setMuted(!muted)
        }}>
          {muted?<MicOff size={18} color="var(--danger)"/>:<Mic size={18}/>}
        </button>
        {mic && <>
          <button title={cameraLabel} aria-label={cameraLabel} aria-pressed={!!camera} disabled={!connected || requesting}
            onClick={toggleCamera}>{camera?<Video size={18} color="var(--online)"/>:<VideoOff size={18}/>}</button>
          {joined && room.presenter!==undefined &&
            <button className="share" title={screenLabel} aria-label={screenLabel} aria-pressed={local}
              disabled={screen.busy || (!!room.presenter && !local)} onClick={local?screen.stop:screen.start}>
              {local?<MonitorOff size={18}/>:<MonitorUp size={18}/>}
            </button>}
          <button className="hangUp" title="Выйти из звонка" aria-label="Выйти из звонка" onClick={()=>leave()}>
            <PhoneOff size={18}/>
          </button>
        </>}
      </div>
      {blocked && <button title="Включить звук" onClick={()=>void audio.current?.play().then(()=>setBlocked(false))}><Volume2 size={16}/><span>Включить звук</span></button>}
      {error && <small role="alert">{error}</small>}
    </div>
  </>
}
