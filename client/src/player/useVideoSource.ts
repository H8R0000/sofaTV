import { useEffect, useRef, useState, type RefObject, type VideoHTMLAttributes, type SyntheticEvent } from 'react'
import type Hls from 'hls.js'
import { positionAt, type Playback } from '../../../shared/playback.ts'
import { bufferSegments, bufferedAhead, readyToStart } from './playbackControl.ts'

export function useVideoSource(video: RefObject<HTMLVideoElement | null>, src: string, hasStream: boolean, state: Playback, volume: RefObject<number>) {
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [failed, setFailed] = useState(false)
  const [segments,setSegments]=useState<ReturnType<typeof bufferSegments>>([])
  const local=src.startsWith('blob:')
  const stream=hasStream && !local
  const engine=useRef<Hls|null>(null)
  const [tracks,setTracks]=useState<string[]>([])
  const [audio,setAudio]=useState(0)
  const [fallback,setFallback]=useState(false)

  function updateBuffer(el:HTMLVideoElement) {
    setSegments(bufferSegments(el.buffered,el.duration,engine.current ? undefined : el.currentTime))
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

  function updatePosition(event: SyntheticEvent<HTMLVideoElement>) {
    const el = event.currentTarget
    setCurrent(el.currentTime)
    updateBuffer(el)
  }

  function canStart(el: HTMLVideoElement) {
    const nativeReadyState = engine.current ? undefined : el.readyState
    return !el.error && readyToStart(bufferedAhead(el.buffered, el.currentTime),
      duration - el.currentTime, local, el.seeking, nativeReadyState)
  }

  function selectAudio(index: number) {
    if (engine.current) engine.current.audioTrack = index
  }

  const videoProps: VideoHTMLAttributes<HTMLVideoElement> = {
    src: stream ? undefined : src,
    onError(e) {
      if (e.target === e.currentTarget) setFailed(true)
    },
    onLoadedMetadata(e) {
      const el = e.currentTarget
      el.volume = volume.current
      if (Number.isFinite(el.duration)) setDuration(el.duration)
      updateBuffer(el)
    },
    onDurationChange(e) {
      const el = e.currentTarget
      if (el.readyState && Number.isFinite(el.duration)) setDuration(el.duration)
    },
    onProgress: e => updateBuffer(e.currentTarget),
    onSeeking: updatePosition,
    onSeeked: updatePosition,
    onTimeUpdate: updatePosition
  }
  return {videoProps, current, duration, failed, fallback, canStart, tracks, audio, selectAudio, segments}
}
