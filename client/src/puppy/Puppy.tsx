import { useEffect, useRef } from 'react'
import { place, pose, walk } from './behavior.ts'
import { frame } from './sprite.ts'

export function Puppy({room,playing}:{room:boolean,playing:boolean}) {
  const button=useRef<HTMLButtonElement>(null)
  const position=useRef<{x:number,bottom:number} | null>(null)

  useEffect(()=>{
    const pet=button.current!
    const area=pet.parentElement!
    const canvas=pet.querySelector('canvas')!
    const context=canvas.getContext('2d')!
    const reduced=matchMedia('(prefers-reduced-motion: reduce)')
    const start=performance.now()
    let active=start, happyUntil=0, sitUntil=0, direction=-1, facing=1
    let pointer:PointerEvent | undefined
    let drag:{id:number,left:number,top:number,x:number,y:number,lift:number} | undefined
    let moved=false
    let lastFrame=''

    function wake() { active=performance.now() }
    function render() {
      if (document.hidden || document.fullscreenElement) return
      const now=performance.now()
      const bounds=area.getBoundingClientRect()
      const size=pet.offsetWidth
      if (!size) return
      const width=Math.max(0,bounds.width-size), height=Math.max(0,bounds.height-size)
      let {x,bottom}=room?{x:width/2,bottom:0}:position.current??{x:width*.8,bottom:0}
      const dx=pointer?pointer.clientX-bounds.left-x-size/2:0
      const dy=pointer?pointer.clientY-bounds.bottom+bottom+size/2:0
      const near=!!pointer && Math.hypot(dx,dy)<size*1.35
      const still=reduced.matches || bottom>0 || !!drag || now<sitUntil || pet.matches(':focus-visible')
      const action=pose({room,playing,still,near,pet:now<happyUntil,carried:!!drag && moved,
        idle:now-active,elapsed:now-start})
      if (action==='walk') {
        const next=walk(x,direction,width,4)
        x=next.x
        direction=next.direction
        facing=direction
      }
      if (!room) {
        position.current=place(x,bottom,width,height)
        pet.style.transform=`translate(${Math.round(position.current.x)}px,${-Math.round(position.current.bottom)}px)`
      } else pet.style.transform=''
      const tick=reduced.matches?0:Math.floor((now-start)/100)
      const look=near && action==='sit'?facing*Math.sign(Math.trunc(dx/14)):0
      canvas.style.transform=facing<0?'scaleX(-1)':''
      const key=`${action} ${look} ${action==='sleep'?Math.floor(tick/12):tick}`
      if (key===lastFrame) return
      lastFrame=key
      const pixels=frame(action,tick,look)
      context.clearRect(0,0,canvas.width,canvas.height)
      pixels.forEach((row,y)=>{
        for(let x=0;x<row.length;) {
          const color=row[x], start=x++
          while (x<row.length && row[x]===color) x++
          if (!color) continue
          context.fillStyle=color
          context.fillRect(start,y,x-start,1)
        }
      })
    }

    function down(event:PointerEvent) {
      if (room || !event.isPrimary || event.button!==0) return
      const rect=pet.getBoundingClientRect()
      drag={id:event.pointerId,left:event.clientX-rect.left,top:event.clientY-rect.top,x:event.clientX,y:event.clientY,lift:0}
      moved=false
      pet.setPointerCapture(event.pointerId)
    }
    function move(event:PointerEvent) {
      wake()
      pointer=event.pointerType==='touch'?undefined:event
      if (!drag || drag.id!==event.pointerId) return
      const distance=Math.hypot(event.clientX-drag.x,event.clientY-drag.y)
      if (!moved && distance<5) return
      happyUntil=0
      moved=true
      const bounds=area.getBoundingClientRect(), size=pet.offsetWidth
      // Переносим точку захвата к загривку без скачка в начале движения.
      if (!size) return
      drag.lift=Math.max(drag.lift,Math.min(1,distance/size))
      const left=drag.left+(size*.5-drag.left)*drag.lift
      const top=drag.top+(size*.22-drag.top)*drag.lift
      position.current=place(event.clientX-left-bounds.left,bounds.bottom-event.clientY+top-size,
        bounds.width-size,bounds.height-size)
      render()
    }
    function release(event:PointerEvent) {
      if (event.pointerId!==drag?.id) return
      drag=undefined
      if (moved) {
        wake()
        sitUntil=active+1000
        render()
      }
    }
    function stroke(event:MouseEvent) {
      if (moved && event.detail) return
      wake()
      happyUntil=active+1600
      render()
    }

    const controller=new AbortController()
    const options={signal:controller.signal}
    pet.addEventListener('pointerdown',down,options)
    pet.addEventListener('lostpointercapture',release,options)
    pet.addEventListener('click',stroke,options)
    window.addEventListener('pointermove',move,options)
    window.addEventListener('pointerdown',wake,options)
    window.addEventListener('keydown',wake,options)
    window.addEventListener('scroll',wake,options)
    render()
    const timer=window.setInterval(render,100)
    return ()=>{ controller.abort(); window.clearInterval(timer) }
  },[room,playing])

  return <div className={room?'puppyDock':'puppyRun'}>
    <button ref={button} className="puppy" aria-label="Погладить щенка">
      <canvas width="80" height="80" aria-hidden="true"/>
    </button>
  </div>
}
