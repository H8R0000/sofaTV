import { useEffect, useState } from 'react'
import { Maximize, Minimize, PanelRightClose, PanelRightOpen } from 'lucide-react'
import { toggleRoomFullscreen } from './fullscreen.ts'

export function FullscreenButton() {
  const [active,setActive]=useState(()=>!!document.fullscreenElement)
  const [failed,setFailed]=useState(false)
  const [hidden,setHidden]=useState(false)
  useEffect(()=>{
    const update=()=>{
      setActive(!!document.fullscreenElement)
      setHidden(false)
    }
    document.addEventListener('fullscreenchange',update)
    return ()=>document.removeEventListener('fullscreenchange',update)
  },[])
  const label=active?'Выйти из полноэкранного режима':'Комната во весь экран'
  const panelLabel=hidden?'Показать панель':'Скрыть панель'
  return <>
    {failed && <small role="alert">Полный экран недоступен</small>}
    {active && <button title={panelLabel} aria-label={panelLabel} data-panel-hidden={hidden || undefined}
      onClick={()=>setHidden(!hidden)}>
      {hidden?<PanelRightOpen/>:<PanelRightClose/>}
    </button>}
    <button title={label} aria-label={label} onClick={event=>{
      setFailed(false)
      void toggleRoomFullscreen(event.currentTarget).catch(()=>setFailed(true))
    }}>{active?<Minimize/>:<Maximize/>}</button>
  </>
}
