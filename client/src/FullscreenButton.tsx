import { useEffect, useState } from 'react'
import { Maximize, Minimize } from 'lucide-react'
import { toggleRoomFullscreen } from './fullscreen.ts'

export function FullscreenButton() {
  const [active,setActive]=useState(()=>!!document.fullscreenElement)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    const update=()=>setActive(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange',update)
    return ()=>document.removeEventListener('fullscreenchange',update)
  },[])
  const label=active?'Выйти из полноэкранного режима':'Комната во весь экран'
  return <>
    {failed && <small role="alert">Полный экран недоступен</small>}
    <button title={label} aria-label={label} onClick={event=>{
      setFailed(false)
      void toggleRoomFullscreen(event.currentTarget).catch(()=>setFailed(true))
    }}>{active?<Minimize/>:<Maximize/>}</button>
  </>
}
