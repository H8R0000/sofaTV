import { useEffect, useRef, useState } from 'react'
import type { Signal } from './Voice'
import { savedAvatar } from '../app/Appearance'
import { type Snapshot, isNewer, localPlayback } from '../../../shared/playback.ts'

export function useRoom(setError: (message: string) => void) {
  const socket = useRef<WebSocket | null>(null)
  const [room, setRoom] = useState<Snapshot | null>(null)
  const [signal,setSignal]=useState<Signal|null>(null)

  useEffect(() => {
    let timer: number
    function connect() {
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/room?room=main&viewing=0')
      socket.current = ws
      ws.onopen = () => {
        const name = localStorage.getItem('viewerName')
        ws.send(JSON.stringify({type:'name',name:name ?? '',avatar:savedAvatar()}))
      }
      ws.onmessage = event => {
        const next: Snapshot | {error:string} | Signal = JSON.parse(event.data)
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

  return {room, signal, socket, send}
}
