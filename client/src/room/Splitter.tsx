import { useLayoutEffect, useRef } from 'react'
import { dragPanes, paneSize, sidebarWidth, navigationMax, type Pane } from './room.ts'

type Target=Pane|'corner'
const panes:Pane[]=['sidebar','chat']

function current(handle:HTMLElement) {
  return Number(handle.getAttribute('aria-valuenow'))
}

function storageKey(handle:HTMLElement,pane:Pane) {
  return 'sofaTV.'+(handle.classList.contains('navResize')?'navigation':pane)
}

function resize(handle:HTMLElement,pane:Pane,value?:number) {
  const parent=handle.parentElement!
  const vertical=pane==='sidebar'
  const nav=parent.querySelector<HTMLElement>(':scope > .navigation')
  const desired=value ?? Number(localStorage.getItem(storageKey(handle,pane)))
  if (nav && handle.classList.contains('navResize')) {
    const min=220
    const max=navigationMax(parent.clientWidth,matchMedia('(min-width:981px)').matches)
    if (value===undefined && !desired) {
      if (max<250) parent.style.setProperty('--navigation',max+'px')
      else parent.style.removeProperty('--navigation')
    }
    else parent.style.setProperty('--navigation',Math.max(min,Math.min(max,Math.round(desired)))+'px')
    handle.setAttribute('aria-valuemin',String(min))
    handle.setAttribute('aria-valuemax',String(max))
    handle.setAttribute('aria-valuenow',String(nav.offsetWidth))
    return
  }
  const total=vertical ? parent.clientWidth-(nav?.offsetWidth ?? 0) : parent.clientHeight
  if (!total) return
  const size=value!==undefined ? paneSize(pane,value,total,!!nav) :
    vertical ? sidebarWidth(total,desired,!!nav) : paneSize(pane,desired,total)
  parent.style.setProperty('--'+pane,size+'px')
  handle.setAttribute('aria-valuemin',String(paneSize(pane,0,total,!!nav)))
  handle.setAttribute('aria-valuemax',String(paneSize(pane,total,total,!!nav)))
  handle.setAttribute('aria-valuenow',String(size))
}

function handles(el:HTMLElement) {
  const layout=el.closest('.roomLayout')
  if (!layout) return {sidebar:el,chat:null}
  return {
    sidebar:layout.querySelector<HTMLElement>('.splitter.sidebar')!,
    chat:layout.querySelector<HTMLElement>('.splitter.chat')!
  }
}

export function Splitter({pane,navigation=false}:{pane:Pane,navigation?:boolean}) {
  const ref=useRef<HTMLDivElement>(null)
  const vertical=pane==='sidebar'
  const drag=useRef<{
    target:Target, x:number, y:number, start:Record<Pane,number>, bars:ReturnType<typeof handles>
  } | null>(null)

  useLayoutEffect(()=>{
    const el=ref.current!
    resize(el,pane)
    let pending=0
    const update=()=>{
      pending=0
      if (!el.classList.contains('dragging')) resize(el,pane)
    }
    const inRoom=!!el.closest('.roomLayout')
    const observer=new ResizeObserver(()=>{
      if (inRoom) update()
      else if (!pending) pending=requestAnimationFrame(update)
    })
    observer.observe(el.parentElement!)
    const nav=el.parentElement!.querySelector(':scope > .navigation')
    if (nav) observer.observe(nav)
    return ()=>{observer.disconnect();cancelAnimationFrame(pending)}
  },[pane,navigation])

  return <div ref={ref} className={'splitter '+(navigation?'navResize':pane)} role="separator" tabIndex={0}
    aria-label={navigation?'Ширина меню':vertical?'Ширина боковой панели':'Высота чата'}
    aria-orientation={vertical?'vertical':'horizontal'}
    onPointerDown={event=>{
      if(event.button!==0 || !event.isPrimary) return
      const el=event.currentTarget
      const target=event.target===el ? pane : 'corner'
      const bars=handles(el)
      const start={sidebar:current(bars.sidebar),chat:bars.chat ? current(bars.chat) : 0}
      drag.current={target,bars,start,x:event.clientX,y:event.clientY}
      for(const p of panes) if(target==='corner'||p===target) bars[p]?.classList.add('dragging')
      el.classList.toggle('diagonal',target==='corner')
      el.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event=>{
      if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
      const {start,target,bars,x,y}=drag.current
      const sizes=dragPanes(start,target,navigation?x-event.clientX:event.clientX-x,event.clientY-y)
      for(const p of panes) if(bars[p] && sizes[p]!==undefined) resize(bars[p],p,sizes[p])
    }}
    onLostPointerCapture={()=>{
      if (!drag.current) return
      const {bars,target}=drag.current
      for(const p of panes) {
        if(!bars[p] || (target!=='corner' && p!==target)) continue
        bars[p].classList.remove('dragging','diagonal')
        localStorage.setItem(storageKey(bars[p],p),String(current(bars[p])))
      }
      drag.current=null
    }}
    onDoubleClick={event=>{
      const bars=handles(event.currentTarget)
      for(const p of panes) {
        if(!bars[p]) continue
        if(p!==pane && (vertical || event.clientX>event.currentTarget.getBoundingClientRect().left+4)) continue
        localStorage.removeItem(storageKey(bars[p],p))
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
      resize(el,pane,current(el)+(navigation?-delta:delta))
      localStorage.setItem(storageKey(el,pane),String(current(el)))
    }}>
    {!vertical && <span className="corner" aria-hidden="true"/>}
  </div>
}
