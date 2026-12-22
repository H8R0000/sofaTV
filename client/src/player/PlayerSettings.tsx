import { useEffect, useRef, useState, type ReactNode } from 'react'
import { RefreshCw, Settings } from 'lucide-react'

export function PlayerSettings({ready,sync,children}:{ready:boolean,sync:()=>void,children:ReactNode}) {
  const [open,setOpen]=useState(false)
  const root=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if (!open) return
    function outside(e:Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e:KeyboardEvent) {
      if (e.key==='Escape') {
        setOpen(false)
        root.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('focusin',outside)
    document.addEventListener('keydown',escape)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('focusin',outside)
      document.removeEventListener('keydown',escape)
    }
  },[open])
  return <div className="playerSettings" ref={root}>
    <button aria-expanded={open} aria-label="Настройки плеера" title="Настройки плеера" onClick={()=>setOpen(!open)}><Settings/></button>
    <div hidden={!open} className="playerMenu" onClick={e=>{
      if ((e.target as Element).closest('button,a')) setOpen(false)
    }}>
      {children}
      <button disabled={!ready} onClick={sync}><RefreshCw size={17}/>Синхронизировать</button>
    </div>
  </div>
}
