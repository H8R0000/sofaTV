import { useLayoutEffect, useRef } from 'react'
import { dragPanes, paneSize, type Pane } from '../../shared/room.ts'

type Target=Pane|'corner'
const panes:Pane[]=['sidebar','chat']

function current(handle:HTMLElement) {
  return Number(handle.getAttribute('aria-valuenow'))
}

function resize(handle:HTMLElement,pane:Pane,value?:number) {
  const parent=handle.parentElement!
  const vertical=pane==='sidebar'
  const total=vertical ? parent.clientWidth : parent.clientHeight
  if (!total) return
  const fallback=vertical ? Math.min(350,total*0.23) : Math.min(220,total*0.31)
  const desired=value ?? (Number(localStorage.getItem('sofaTV.'+pane)) || fallback)
  const size=paneSize(pane,desired,total)
  parent.style.setProperty('--'+pane,size+'px')
  handle.setAttribute('aria-valuemin',String(paneSize(pane,0,total)))
  handle.setAttribute('aria-valuemax',String(paneSize(pane,total,total)))
  handle.setAttribute('aria-valuenow',String(size))
}

function handles(el:HTMLElement) {
  const layout=el.closest('.roomLayout')!
  return {
    sidebar:layout.querySelector<HTMLElement>('.splitter.sidebar')!,
    chat:layout.querySelector<HTMLElement>('.splitter.chat')!
  }
}

export function Splitter({pane}:{pane:Pane}) {
  const ref=useRef<HTMLDivElement>(null)
  const vertical=pane==='sidebar'
  const drag=useRef<{
    target:Target, x:number, y:number, start:Record<Pane,number>, bars:Record<Pane,HTMLElement>
  } | null>(null)

  useLayoutEffect(()=>{
    const el=ref.current!
    resize(el,pane)
    const observer=new ResizeObserver(()=>{
      if (!el.classList.contains('dragging')) resize(el,pane)
    })
    observer.observe(el.parentElement!)
    return ()=>observer.disconnect()
  },[pane])

  return <div ref={ref} className={'splitter '+pane} role="separator" tabIndex={0}
    aria-label={vertical?'Ширина боковой панели':'Высота чата'}
    aria-orientation={vertical?'vertical':'horizontal'}
    onPointerDown={event=>{
      if(event.button!==0 || !event.isPrimary) return
      const el=event.currentTarget
      const target=event.target===el ? pane : 'corner'
      const bars=handles(el)
      const start={sidebar:current(bars.sidebar),chat:current(bars.chat)}
      drag.current={target,bars,start,x:event.clientX,y:event.clientY}
      for(const p of panes) if(target==='corner'||p===target) bars[p].classList.add('dragging')
      el.classList.toggle('diagonal',target==='corner')
      el.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event=>{
      if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
      const {start,target,bars,x,y}=drag.current
      const sizes=dragPanes(start,target,event.clientX-x,event.clientY-y)
      for(const p of panes) if(sizes[p]!==undefined) resize(bars[p],p,sizes[p])
    }}
    onLostPointerCapture={()=>{
      if (!drag.current) return
      const {bars,target}=drag.current
      for(const p of panes) {
        if(target!=='corner' && p!==target) continue
        bars[p].classList.remove('dragging','diagonal')
        localStorage.setItem('sofaTV.'+p,String(current(bars[p])))
      }
      drag.current=null
    }}
    onDoubleClick={event=>{
      const bars=handles(event.currentTarget)
      for(const p of panes) {
        if(p!==pane && !vertical && event.clientX>bars.chat.getBoundingClientRect().left+4) continue
        if(p!==pane && vertical) continue
        localStorage.removeItem('sofaTV.'+p)
        resize(bars[p],p)
      }
    }}
    onKeyDown={event=>{
      const step=event.shiftKey ? 40 : 10
      const delta=event.key===(vertical?'ArrowLeft':'ArrowUp') ? step :
        event.key===(vertical?'ArrowRight':'ArrowDown') ? -step : 0
      if (!delta) return
      event.preventDefault()
      const el=event.currentTarget
      resize(el,pane,current(el)+delta)
      localStorage.setItem('sofaTV.'+pane,String(current(el)))
    }}>
    {!vertical && <span className="corner" aria-hidden="true"/>}
  </div>
}
