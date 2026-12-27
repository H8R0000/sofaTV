import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { label:string }

export function IconButton({label,...props}:Props) {
  const button=useRef<HTMLButtonElement>(null)
  const hint=useRef<HTMLSpanElement>(null)
  const [state,setState]=useState<'hidden'|'waiting'|'visible'>('hidden')
  const active=state!=='hidden'
  const hide=()=>setState('hidden')
  const show=()=>setState(current=>current==='hidden'?'waiting':current)

  useEffect(()=>{
    if (!active) return
    const timer=setTimeout(()=>setState('visible'),450)
    const controller=new AbortController()
    const {signal}=controller
    window.addEventListener('keydown',hide,{signal})
    window.addEventListener('pointerdown',hide,{signal,capture:true})
    window.addEventListener('pointerover',event=>{
      if (!button.current?.contains(event.target as Node)) hide()
    },{signal})
    window.addEventListener('scroll',hide,{signal,capture:true})
    window.addEventListener('resize',hide,{signal})
    window.addEventListener('blur',hide,{signal})
    return ()=>{
      clearTimeout(timer)
      controller.abort()
    }
  },[active])

  useLayoutEffect(()=>{
    const el=hint.current
    if (!el) return
    const r=button.current!.getBoundingClientRect()
    const nav=button.current!.closest('.navigation')?.getBoundingClientRect()
    const right=nav && nav.width>=el.offsetWidth+16 ? nav.right : innerWidth
    const x=r.left+(r.width-el.offsetWidth)/2
    el.style.left=Math.max(8,Math.min(x,right-el.offsetWidth-8))+'px'
    el.style.top=(r.top>=el.offsetHeight+16?r.top-el.offsetHeight-8:r.bottom+8)+'px'
  },[state,label])

  return <>
    <button {...props} ref={button} aria-label={label}
      onPointerEnter={e=>{if(e.pointerType==='mouse' && !e.buttons) show()}}
      onPointerLeave={hide} onBlur={hide}
      onFocus={e=>{if(e.currentTarget.matches(':focus-visible')) show()}}/>
    {state==='visible' && createPortal(
      <span className="buttonHint" ref={hint} aria-hidden="true">{label}</span>,document.fullscreenElement ?? document.body)}
  </>
}
