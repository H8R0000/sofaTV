import { useEffect, useMemo, useRef, useState } from 'react'
import { withNicknames } from './room.ts'
import type { Signal } from './Voice'
import { savedAvatar } from '../app/Appearance'
import { type Snapshot, isNewer, localPlayback } from '../../../shared/playback.ts'

function browserId() {
  const saved=localStorage.getItem('sofaTV.browser')
  if (saved && /^[a-f0-9]{32}$/.test(saved)) return saved
  const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
  localStorage.setItem('sofaTV.browser',id)
  return id
}

export function useRoom(setError: (message: string) => void,library:boolean,voiceDenied:(reason:string)=>void) {
  const socket = useRef<WebSocket | null>(null)
  const [room, setRoom] = useState<Snapshot | null>(null)
  const [signal,setSignal]=useState<Signal|null>(null)

  const session=room?.presence && room.self
  useEffect(()=>{
    if (!session) return
    let idle=false
    let timer:number
    const report=()=>send({type:'activity',library,idle})
    function active() {
      if (idle) {
        idle=false
        report()
      }
      clearTimeout(timer)
      timer=window.setTimeout(()=>{idle=true;report()},5*60*1000)
    }
    const events=['pointermove','pointerdown','keydown','wheel','focus']
    report()
    active()
    for (const event of events) window.addEventListener(event,active,{passive:true})
    return ()=>{
      clearTimeout(timer)
      for (const event of events) window.removeEventListener(event,active)
    }
  },[session,library])

  useEffect(() => {
    let timer: number
    function connect() {
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/room?room=main&viewing=0&browser='+browserId())
      socket.current = ws
      ws.onopen = () => {
        const name = localStorage.getItem('viewerName')
        ws.send(JSON.stringify({type:'name',name:name ?? '',avatar:savedAvatar()}))
      }
      ws.onmessage = event => {
        const next: Snapshot | {error:string,voiceDenied?:string} | Signal = JSON.parse(event.data)
        if ('voiceDenied' in next && next.voiceDenied) return voiceDenied(next.voiceDenied)
        if ('error' in next) return setError(next.error)
        if ('type' in next) return setSignal(next)
        if (!next.voice?.includes(next.self) || next.voice.length<2) setSignal(null)
        next.state = localPlayback(next.state,next.serverNow,Date.now())
        setRoom(prev => prev && prev.roomId===next.roomId && !isNewer(prev.state, next.state)
          ? {...next, state: prev.state} : next)
      }
      ws.onclose = () => {
        setRoom(null)
        setSignal(null)
        timer = window.setTimeout(connect, 1500)
      }
    }
    connect()
    return () => {
      clearTimeout(timer)
      if (socket.current) {
        socket.current.onmessage = null
        socket.current.onclose = null
        socket.current.close()
      }
    }
  }, [])

  function send(message: object) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message))
  }

  const prefix='sofaTV.nickname.'+(room?.profileId ?? room?.self)+'.'
  const [revision,refresh]=useState(0)
  useEffect(()=>{
    function sync(event:StorageEvent) {
      if (!event.key || event.key.startsWith(prefix)) refresh(n=>n+1)
    }
    window.addEventListener('storage',sync)
    return ()=>window.removeEventListener('storage',sync)
  },[prefix])
  const display=useMemo(()=>room && withNicknames(room,id=>localStorage.getItem(prefix+id)),[room,prefix,revision])
  function rename(id:string,value:string) {
    const name=value.trim().slice(0,24)
    if (name) localStorage.setItem(prefix+id,name)
    else localStorage.removeItem(prefix+id)
    refresh(n=>n+1)
  }
  return {room:display, profiles:room?.presence, rename, signal, socket, send}
}
