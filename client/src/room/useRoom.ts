import { useEffect, useRef, useState } from 'react'
import type { Signal } from './Voice'
import { type Snapshot, isNewer, localPlayback } from '../../../shared/playback.ts'

export function useRoom(channel: string, setError: (message: string) => void) {
  const pending=useRef<{room:string,url?:string,id:string,resume:boolean,expected:string|null}|null>(null)
  const socket = useRef<WebSocket | null>(null)
  const [room, setRoom] = useState<Snapshot | null>(null)
  const [signal,setSignal]=useState<Signal|null>(null)

  useEffect(() => {
    let timer: number
    function connect() {
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/room' + (channel?'?room='+channel:''))
      socket.current = ws
      ws.onopen = () => {
        const name = localStorage.getItem('viewerName')
        if (name) ws.send(JSON.stringify({type:'name',name}))
      }
      ws.onmessage = event => {
        const next: Snapshot | {error:string} | Signal = JSON.parse(event.data)
        if ('error' in next) return setError(next.error)
        if ('type' in next) return setSignal(next)
        if (next.created) {location.hash='/room/'+next.created;return}
        if (channel && !next.roomId) {location.hash='/';return}
        const request=pending.current
        if (request && request.room===next.roomId) {
          pending.current=null
          if (next.current!==request.id) ws.send(JSON.stringify({type:request.url?'open':'select',...request}))
        }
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
  }, [channel])

  function send(message: object) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message))
  }

  return {room, signal, socket, pending, send}
}
