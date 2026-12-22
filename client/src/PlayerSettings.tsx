import { useEffect, useRef, useState, type ReactNode } from 'react'
import { RefreshCw, Settings } from 'lucide-react'
import { shortcut } from '../../shared/player.ts'

export function useShortcuts(current:number,duration:number,seek:(position:number)=>void,toggle:()=>void) {
  const pending=useRef({position:0,until:0})
  useEffect(()=>{
    function keydown(event:KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const el=event.target
      if (!(el instanceof HTMLElement)) return
      const busy=el.isContentEditable || !!el.closest('textarea,select,input:not([data-timeline]),[role=separator],.playerMenu,a,button:focus-visible')
      if (!busy && event.key===' ' && event.repeat) event.preventDefault()
      const now=performance.now()
      const base=now<pending.current.until ? pending.current.position : current
      const action=shortcut(event.key,base,duration,busy,event.repeat)
      if (action===null) return
      event.preventDefault()
      if (action==='toggle') toggle()
      else {
        pending.current={position:action,until:now+350}
        seek(action)
      }
    }
    // A mouse click must not turn the next Space into a second click on that control.
    function releaseButton(event:MouseEvent) {
      if (!event.detail || !(event.target instanceof Element)) return
      const button=event.target.closest<HTMLButtonElement>('.controls button')
      if (button && button===document.activeElement) button.blur()
    }
    window.addEventListener('click',releaseButton)
    window.addEventListener('keydown',keydown)
    return ()=>{
      window.removeEventListener('click',releaseButton)
      window.removeEventListener('keydown',keydown)
    }
  },[current,duration,seek,toggle])
}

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
