import { createPortal } from 'react-dom'
import { Avatar } from '../app/Appearance'
import { IconButton } from '../ui/IconButton'
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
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
import { callAction, callPing, signalBars, canJoinCall, roomPeople, callingElsewhere, micMuted, autoJoin } from './room.ts'
import { CallNotice, HomeVoice } from './CallInvite'

export type Signal = {type:'signal',from:string,data:RTCSessionDescriptionInit}
export type VoiceActions={enter:()=>void,dial:(target:string)=>void,denied:(reason:string)=>void}
const micKey='sofaTV.micEnabled'
const leftKey='sofaTV.leftVoice'

function Camera({stream,self,back}:{stream:MediaStream,self:boolean,back?:()=>void}) {
  const ref=useRef<HTMLVideoElement>(null)
  useEffect(()=>{
    const el=ref.current!
    el.srcObject=stream
    return ()=>{el.srcObject=null}
  },[stream])
  const video=<video className={self?'camera mirror':'camera'} ref={ref} autoPlay muted playsInline
    onPlaying={e=>e.currentTarget.classList.add('playing')}
    onEmptied={e=>e.currentTarget.classList.remove('playing')}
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

// При выходе сохраняем только подпись строки. Потоки и кнопки удаляются сразу.
type CallLabel={id:string,name:string,avatar?:number|null,position:number}
function useLeaving(room:Snapshot) {
  const previous=useRef<CallLabel[]>([])
  const [leaving,setLeaving]=useState<CallLabel[]>([])
  useLayoutEffect(()=>{
    const removed=previous.current.filter(person=>!room.voice.includes(person.id))
    previous.current=room.members.filter(id=>room.voice.includes(id)).map((id,position)=>{
      const i=room.members.indexOf(id)
      return {id,name:room.names[i],avatar:room.avatars?.[i],position}
    })
    if (removed.length && matchMedia('(prefers-reduced-motion:no-preference)').matches) setLeaving(removed)
  },[room.members,room.names,room.avatars,room.voice])
  useEffect(()=>{
    if (!leaving.length) return
    const timer=setTimeout(()=>setLeaving([]),160)
    return ()=>clearTimeout(timer)
  },[leaving])
  return leaving.filter(person=>!room.voice.includes(person.id))
}

export function Voice({room,signal,send,roster,people,stage,ref}:{
  ref:Ref<VoiceActions>
  stage:HTMLElement|null
  room:Snapshot,signal:Signal|null,send:(m:object)=>void,roster:HTMLElement|null,people:HTMLElement|null
}) {
  const [mic,setMic]=useState<MediaStream|null>(null)
  const [remote,setRemote]=useState<MediaStream|null>(null)
  const [busy,setBusy]=useState(false)
  const [connected,setConnected]=useState(false)
  const [muted,setMuted]=useState(()=>micMuted(localStorage.getItem(micKey)))
  const pending=useRef(false)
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
  const latest=useRef(room)
  latest.current=room
  function dial(invite:string) {
    if (room.reserved) return
    if (joined) send({type:'voice',enabled:true,invite})
    else void join({invite})
  }
  useImperativeHandle(ref,()=>({
    enter() {
      if (autoJoin(sessionStorage.getItem(leftKey)==='1',!!room.reserved)) void join()
    },
    dial,
    denied(reason) {
      if (!joined) setMic(null)
      setError(reason)
    }
  }))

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
  function hangUp() {
    sessionStorage.setItem(leftKey,'1')
    leave()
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
  async function join(request:{invite?:string,accept?:string}={}) {
    if (pending.current || mic || !canJoinCall(room.voice,room.self,busy,elsewhere)) return
    if (room.reserved && !request.accept) return
    if (!navigator.mediaDevices?.getUserMedia) return setError('Для звонка нужен HTTPS')
    pending.current=true
    setBusy(true)
    setError('')
    let ctx:AudioContext|undefined
    try {
      ctx=new AudioContext()
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
      const current=latest.current
      if (!alive.current || !canJoinCall(current.voice,current.self,false,callingElsewhere(current)) ||
        (request.accept ? current.invitation?.id!==request.accept : current.reserved)) {
        stream.getTracks().forEach(t=>t.stop())
        void ctx.close()
        return
      }
      context.current=ctx
      stream.getAudioTracks()[0].onended=()=>leave('Микрофон отключён')
      stream.getAudioTracks()[0].enabled=!muted
      setMic(stream)
      sessionStorage.removeItem(leftKey)
      send({type:'voice',enabled:true,...request})
    } catch {
      void ctx?.close()
      setError('Нет доступа к микрофону')
    } finally {pending.current=false;setBusy(false)}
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
  const leaving=useLeaving(room)
  const roomCalls=room.presence ? roomPeople(room.presence).calls : room.voice
  const members=(panel:'menu'|'room')=>{
    const calls=panel==='room'?roomCalls:room.voice
    const rows=room.members.filter(id=>calls.includes(id)).map(id=>{
      const index=room.members.indexOf(id)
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
    })
    if (panel==='menu') for (const person of leaving) {
      rows.splice(person.position,0,<div key={'out-'+person.id} className="leaving" aria-hidden="true" inert>
        <div className="person"><Avatar id={person.avatar} name={person.name}/><span className="personName">{person.name}</span></div>
      </div>)
    }
    return rows
  }
  const micLabel=muted?'Включить микрофон':'Выключить микрофон'
  const cameraLabel=!connected?'Камера доступна в звонке':camera?'Выключить камеру':'Включить камеру'
  const bars=signalBars(connected?ping:null)
  const status=bars?'Пинг до собеседника · '+ping+' мс':connected?'На связи':other?'Соединение':'В звонке один участник'
  return <>
    <audio ref={audio}/>
    {room.invitation && createPortal(<CallNotice key={room.invitation.id} room={room} call={room.invitation}
      busy={busy} accept={accept=>void join({accept})} dismiss={id=>send({type:'dismissCall',id})}/>,layout ?? document.body)}
    {layout && focus && (focus===camera || focus===partnerCamera) &&
      createPortal(<Camera stream={focus} self={focus===camera} back={()=>setFocus(null)}/>,layout)}
    {stage && room.presenter && createPortal(<ScreenPlayer key={room.presenter}
      name={room.names[room.members.indexOf(room.presenter)]} local={local} joined={joined}
      stream={local?screen.capture:joined?incoming:null} stop={screen.stop}/>,stage)}
    {stage && !room.presenter && (joined || !room.reserved) && createPortal(
      <HomeVoice room={room} busy={busy || Boolean(mic)!==joined} join={()=>void join()} hangUp={hangUp} dial={dial}/>,stage)}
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
        </span> : <button className="joinCall" title={action.label}
          aria-label={action.label} disabled={room.reserved || !canJoinCall(room.voice,room.self,busy,elsewhere)} onClick={()=>void join()}>
          <Phone size={16}/><span>{busy?'Подключение…':action.label}</span>
        </button>}
        <IconButton label={micLabel} aria-pressed={!muted} disabled={busy} onClick={()=>{
          if(mic) mic.getAudioTracks()[0].enabled=muted
          localStorage.setItem(micKey,muted?'1':'0')
          setMuted(!muted)
        }}>
          <Mic size={18} aria-hidden="true" color={muted?'var(--danger)':'currentColor'}>
            {muted && <path className="micSlash" d="M2 2 22 22" pathLength="1"/>}
          </Mic>
        </IconButton>
        {mic && <>
          <IconButton label={cameraLabel} aria-pressed={!!camera} disabled={!connected || requesting}
            onClick={toggleCamera}>{camera?<Video size={18} color="var(--online)"/>:<VideoOff size={18}/>}</IconButton>
          {joined && room.presenter!==undefined &&
            <IconButton className="share" label={screenLabel} aria-pressed={local}
              disabled={screen.busy || (!!room.presenter && !local)} onClick={local?screen.stop:screen.start}>
              {local?<MonitorOff size={18}/>:<MonitorUp size={18}/>}
            </IconButton>}
          <IconButton className="hangUp" label="Выйти из звонка" onClick={hangUp}>
            <PhoneOff size={18}/>
          </IconButton>
        </>}
      </div>
      {blocked && <button title="Включить звук" onClick={()=>void audio.current?.play().then(()=>setBlocked(false))}><Volume2 size={16}/><span>Включить звук</span></button>}
      {error && <small role="alert">{error}</small>}
    </div>
  </>
}
