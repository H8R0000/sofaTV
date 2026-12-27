import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { IconButton } from '../ui/IconButton'

export function MovieStage({close,children}:{close:()=>void,children:ReactNode}) {
  const timer=useRef<number>(undefined)
  useEffect(()=>()=>clearTimeout(timer.current),[])
  function reveal(stage:HTMLElement) {
    if (!stage.hasAttribute('data-moving')) stage.setAttribute('data-moving','')
    clearTimeout(timer.current)
    timer.current=window.setTimeout(()=>stage.removeAttribute('data-moving'),2200)
  }
  return <section className="stage movieStage"
    onPointerEnter={e=>reveal(e.currentTarget)}
    onPointerMove={e=>reveal(e.currentTarget)}
    onPointerLeave={e=>e.currentTarget.removeAttribute('data-moving')}>
    {children}
    <div className="closeMovie">
      <IconButton label="Закрыть фильм для всех" onClick={close}><X size={21}/></IconButton>
    </div>
  </section>
}
