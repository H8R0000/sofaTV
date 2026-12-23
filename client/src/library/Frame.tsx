import { useEffect, useRef, useState } from 'react'

export function Frame({id,offset,onDuration}:{
  id:string,offset:number,onDuration:(id:string,seconds:number)=>void
}) {
  const ref=useRef<HTMLSpanElement>(null)
  const [image,setImage]=useState('')
  const [fallback,setFallback]=useState(false)
  useEffect(()=>{
    const request=new AbortController()
    let url=''
    async function load() {
      try {
        const res=await fetch('/video/'+id+'/preview',{signal:request.signal})
        if (res.status===404 || res.status===503) return setFallback(true)
        if (!res.ok || res.headers.get('Content-Type')!=='image/jpeg') return
        const blob=await res.blob()
        if (request.signal.aborted) return
        const duration=Number(res.headers.get('X-Video-Duration'))
        if (duration>0) onDuration(id,duration)
        url=URL.createObjectURL(blob)
        setImage(url)
      } catch {
        // Keep the default artwork if the server is unreachable.
      }
    }
    const observer=new IntersectionObserver(entries=>{
      if (!entries.some(entry=>entry.isIntersecting)) return
      observer.disconnect()
      void load()
    },{rootMargin:'180px'})
    observer.observe(ref.current!)
    return ()=>{
      observer.disconnect()
      request.abort()
      if (url) URL.revokeObjectURL(url)
    }
  },[id,onDuration])
  if (image) return <img className="frame ready" src={image} alt="" decoding="async"/>
  if (!fallback) return <span className="frame" ref={ref} aria-hidden="true"/>
  return <video className="frame" aria-hidden="true" muted playsInline preload="metadata" src={'/video/'+id}
    onLoadedMetadata={event=>{
      const el=event.currentTarget
      if (!Number.isFinite(el.duration)) return
      onDuration(id,el.duration)
      el.currentTime=offset>0 && offset<el.duration ? offset : Math.min(20,el.duration*0.15)
    }}
    onSeeked={event=>event.currentTarget.classList.add('ready')}/>
}
