import { useEffect, useRef } from 'react'
import { shortcut } from './playbackControl.ts'

export function useShortcuts(current:number,duration:number,seek:(position:number,from:number)=>void,toggle:()=>void,changeVolume:(delta:number)=>void) {
  const pending=useRef({position:0,until:0})
  useEffect(()=>{
    function keydown(event:KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const el=event.target
      if (!(el instanceof HTMLElement)) return
      const volumeKey=event.key==='ArrowUp' || event.key==='ArrowDown'
      const busy=el.isContentEditable || !!el.closest('textarea,select,input:not([data-timeline]),[role=separator],.playerMenu,a,button:focus-visible') &&
        !(volumeKey && el.matches('[data-volume]'))
      if (!busy && event.key===' ' && event.repeat) event.preventDefault()
      const now=performance.now()
      const base=now<pending.current.until ? pending.current.position : current
      const action=shortcut(event.key,base,duration,busy,event.repeat)
      if (action===null) return
      event.preventDefault()
      if (action==='toggle') toggle()
      else if (typeof action==='object') changeVolume(action.volumeDelta)
      else {
        pending.current={position:action,until:now+350}
        seek(action,base)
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
  },[current,duration,seek,toggle,changeVolume])
}
