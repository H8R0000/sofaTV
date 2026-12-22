import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Mic, MicOff, Phone, PhoneOff, Video, VideoOff, Volume2 } from 'lucide-react'
import { cameraLink } from '../../shared/camera.ts'
import type { Snapshot } from '../../shared/playback.ts'
import { callAction } from '../../shared/room.ts'

export type Signal = {type:'signal',from:string,data:RTCSessionDescriptionInit}

function Camera({stream,self}:{stream:MediaStream,self:boolean}) {
  const ref=useRef<HTMLVideoElement>(null)
  useEffect(()=>{
    const el=ref.current!
    el.srcObject=stream
    return ()=>{el.srcObject=null}
  },[stream])
  return <video className={self?'camera mirror':'camera'} ref={ref} autoPlay muted playsInline/>
}

function Level({stream,context}:{stream:MediaStream|null,context:AudioContext|null}) {
  const bar=useRef<HTMLSpanElement>(null)
  useEffect(()=>{
    if (!stream || !context) return
    const source=context.createMediaStreamSource(stream)
    const meter=context.createAnalyser()
    meter.fftSize=512
    source.connect(meter)
    const samples=new Uint8Array(meter.fftSize)
    const timer=setInterval(()=>{
      meter.getByteTimeDomainData(samples)
      bar.current?.classList.toggle('speaking',samples.some(v=>Math.abs(v-128)>6))
    },100)
    return ()=>{clearInterval(timer);source.disconnect();bar.current?.classList.remove('speaking')}
  },[stream,context])
  return <span className="level" ref={bar}/>
}

export function Voice({room,signal,send}:{room:Snapshot,signal:Signal|null,send:(m:object)=>void}) {
  const [mic,setMic]=useState<MediaStream|null>(null)
  const [remote,setRemote]=useState<MediaStream|null>(null)
  const [busy,setBusy]=useState(false)
  const [connected,setConnected]=useState(false)
  const [muted,setMuted]=useState(false)
  const [expanded,setExpanded]=useState('')
  const [volume,setVolume]=useState(1)
  const [error,setError]=useState('')
  const [blocked,setBlocked]=useState(false)
  const audio=useRef<HTMLAudioElement>(null)
  const context=useRef<AudioContext|null>(null)
  const peer=useRef<RTCPeerConnection|null>(null)
  const link=useRef<ReturnType<typeof cameraLink>|null>(null)
  const [camera,setCamera]=useState<MediaStream|null>(null)
  const [partnerCamera,setPartnerCamera]=useState<MediaStream|null>(null)
  const [requesting,setRequesting]=useState(false)
  const alive=useRef(true)
  const joined=room.voice.includes(room.self)
  const wasJoined=useRef(false)
  const other=joined ? room.voice.find(id=>id!==room.self) : undefined
  const caller=room.voice[0]===room.self
  const action=callAction(room.viewers,room.voice.length)
  const available=useRef(false)
  available.current=!action.disabled

  useEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[])
  useEffect(()=>()=>{
    mic?.getTracks().forEach(t=>t.stop())
    if (mic) {void context.current?.close();context.current=null}
  },[mic])

  function leave(reason='') {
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
    if (mic && !joined && room.voice.length>=2) leave('В звонке уже двое')
  },[mic,joined,room.voice.length])

  useEffect(()=>{
    if (!mic || !other) return
    const pc=peer.current=new RTCPeerConnection()
    const fail=()=>{if(peer.current===pc) leave('Не удалось установить связь')}
    const timeout=setTimeout(fail,20000)
    pc.onconnectionstatechange=()=>{
      setConnected(pc.connectionState==='connected')
      if(pc.connectionState==='connected') clearTimeout(timeout)
      if(pc.connectionState==='failed') fail()
    }
    pc.ontrack=e=>{
      if(e.track.kind==='audio') setRemote(new MediaStream([e.track]))
    }
    // Send a single description including all gathered candidates.
    pc.onicecandidate=e=>{
      if (!e.candidate && peer.current===pc)
        send({type:'signal',target:other,data:pc.localDescription})
    }
    pc.addTrack(mic.getAudioTracks()[0],mic)
    const video=link.current=cameraLink(pc,caller,setPartnerCamera)
    if (caller) void pc.setLocalDescription().catch(fail)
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
    }
  },[mic,other,caller])

  useEffect(()=>{
    const pc=peer.current
    if (!pc || !signal || signal.from!==other || signal.data?.type!==(caller?'answer':'offer')) return
    void pc.setRemoteDescription(signal.data).then(()=>{
      if (!caller && peer.current===pc) {
        link.current?.prepareAnswer()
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

  return <>
    {room.members.map((id,index)=>{
      const self=id===room.self
      const open=expanded===id
      const present=room.voice.includes(id)
      const stream=self?camera:id===other?partnerCamera:null
      const cameraLabel=!connected?'Камера доступна в звонке':camera?'Выключить камеру':'Включить камеру'
      return <div className="member" key={id}>
        <div className="memberLine">
        <button className="person" disabled={self} aria-expanded={self?undefined:open} onClick={()=>setExpanded(open?'':id)}>
          <span className="avatar">{room.names[index].slice(0,1).toUpperCase()}</span>
          <span className="personName" aria-current={self?'true':undefined}>{room.names[index]}</span>
          {present && <Level stream={self?mic:remote} context={context.current}/>}
          {!self && <ChevronDown size={15}/>}
        </button>
        {self && <>
          <button className="device" title={muted?'Включить микрофон':'Выключить микрофон'}
            aria-label={muted?'Включить микрофон':'Выключить микрофон'} disabled={busy} onClick={()=>{
            if(mic) mic.getAudioTracks()[0].enabled=muted
            setMuted(!muted)
          }}>
            {muted?<MicOff size={17} color="#ff909e"/>:<Mic size={17}/>}
          </button>
          <button className="device" title={cameraLabel} aria-label={cameraLabel} disabled={!connected || requesting}
            onClick={toggleCamera}>{camera?<Video size={18} color="#87e8bc"/>:<VideoOff size={18}/>}</button>
        </>}
        </div>
        {open && <div className="audioOptions">
          <label>
            <Volume2 size={16}/>
            <input aria-label="Громкость собеседника" type="range" min="0" max="1" step="0.01"
              value={volume} onChange={e=>{
                const next=Number(e.target.value)
                audio.current!.volume=next
                setVolume(next)
              }}/>
            {Math.round(volume*100)}%
          </label>
        </div>}
        {stream && <Camera stream={stream} self={self}/>}
      </div>
    })}
    <div className="voice">
    <audio ref={audio}/>
    {!mic ? <button disabled={busy || action.disabled} onClick={join}>
      <Phone size={16}/>{busy?'Доступ к микрофону…':action.label}
    </button> : <>
      <div className="callState">
        <span role="status">{connected?'На связи':other?'Соединяемся…':'Ждём ответа'}</span>
        <button title="Выйти из звонка" onClick={()=>leave()}><PhoneOff size={17} color="#ff909e"/></button>
      </div>
      {blocked && <button onClick={()=>void audio.current?.play().then(()=>setBlocked(false))}>Включить звук</button>}
    </>}
    {error && <small role="alert">{error}</small>}
    </div>
  </>
}
