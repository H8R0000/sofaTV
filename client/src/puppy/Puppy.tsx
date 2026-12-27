import { useEffect, useEffectEvent, useRef } from 'react'
import { drop, floorEnd, greeting, landing, lift, mealStep, nextOuting, place, pose, walk, type Company, type Point, type Reaction } from './behavior.ts'
import { frame } from './sprite.ts'

type Props={room:boolean,playing:boolean,company:Company}

function translate({x,bottom}:Point) {
  return `translate(${Math.round(x)}px,${-Math.round(bottom)}px)`
}

export function Puppy({room,playing,company}:Props) {
  const button=useRef<HTMLButtonElement>(null)
  const position=useRef<Point|null>(null)
  const scene=useEffectEvent(()=>({playing,company}))

  useEffect(()=>{
    const pet=button.current!
    const area=pet.parentElement!
    const bed=area.querySelector<HTMLElement>('.puppyBed')
    const dish=area.querySelector<HTMLButtonElement>('.puppyBowl')
    const shadow=area.querySelector<HTMLElement>('.puppyShadow')
    const canvas=pet.querySelector('canvas')!
    const context=canvas.getContext('2d')!
    const reduced=matchMedia('(prefers-reduced-motion: reduce)')
    let last=performance.now(), active=last, lastStroke=-Infinity
    let previous=scene()
    let outing=nextOuting('sit'), distance=0, direction=-1, facing=1
    let reaction:Reaction|undefined=room?undefined:'wave'
    let until=last+1500
    let pointer:PointerEvent | undefined
    let drag:{id:number,left:number,top:number,x:number,y:number,at:number,travel:number,cursor:PointerEvent,caught:boolean} | undefined
    let moved=false, swing=0, swingUntil=0
    let falling:{from:Point,start:number}|undefined
    let eaten:number|undefined
    let lastFrame='', action:Parameters<typeof frame>[0]='sit', since=last

    function react(next:Reaction,now:number) {
      reaction=next
      until=now+(next==='land'?400:1600)
    }
    function wake() {
      const now=performance.now()
      if (!room && now-active>=60_000 && !drag && !reduced.matches) react('stretch',now)
      active=now
    }
    function feed() {
      if (drag || falling || eaten!==undefined) return
      wake()
      reaction=undefined
      eaten=0
      render()
    }

    function carry(now:number,bounds:DOMRect,size:number) {
      if (!drag) return
      const {clientX,clientY}=drag.cursor
      drag.travel=Math.max(drag.travel,Math.hypot(clientX-drag.x,clientY-drag.y))
      const rise=drag.caught ? 12 : lift(now-drag.at,drag.travel)
      if (!rise) return
      moved=true
      eaten=undefined
      reaction=undefined
      falling=undefined
      lastStroke=-Infinity
      // Точка захвата постепенно смещается к загривку.
      const t=Math.min(1,drag.travel/size)
      const left=drag.left+(size*.5-drag.left)*t
      const top=drag.top+(size*.22-drag.top)*t
      const x=clientX-left-bounds.left
      const dx=x-(position.current?.x??x)
      if (Math.abs(dx)>1) {
        swing=-facing*Math.sign(dx)
        swingUntil=now+160
      }
      return {x,bottom:bounds.bottom-clientY+top-size,rise:reduced.matches?0:rise}
    }

    function render() {
      const now=performance.now(), dt=Math.min(100,now-last)
      last=now
      const current=scene()
      const hello=greeting(previous.company,current.company)
      if (current.playing!==previous.playing || now>=until) reaction=undefined
      previous=current
      if (document.hidden || document.fullscreenElement) return
      const bounds=area.getBoundingClientRect(), size=pet.offsetWidth
      if (!size) return
      const width=Math.max(0,bounds.width-size), height=Math.max(0,bounds.height-size)
      const cushion=bed?.offsetWidth ? {x:bed.offsetLeft+(bed.offsetWidth-size)/2,bottom:14} : null
      const bowl=dish?.offsetWidth ? {x:dish.offsetLeft+dish.offsetWidth/2-58,bottom:0} : null
      const end=floorEnd(width,cushion,bowl)
      const reducedMotion=reduced.matches
      let point=room?{x:width/2,bottom:0}:position.current??{x:end*.8,bottom:0}
      const held=carry(now,bounds,size)
      let surface:Point|undefined

      if (!room) {
        if (!bowl) eaten=undefined
        if (!held && !falling && point.bottom>0 && !cushion && eaten===undefined)
          falling={from:{x:end,bottom:point.bottom},start:now}
        if (held) {
          surface=landing(held.x,width,cushion,bowl)
          point={x:held.x,bottom:Math.max(held.bottom,surface.bottom+held.rise)}
        } else if (falling) {
          surface=landing(falling.from.x,width,cushion,bowl)
          point=drop(falling.from,surface,now-falling.start,reducedMotion)
          if (point===surface) {
            falling=undefined
            outing={action:'sit',duration:1800}
            if (surface===bowl) eaten=0
            else if (!reducedMotion) react('land',now)
          }
        } else if (eaten===undefined) point=point.bottom && cushion ? cushion : place(point.x,0,end,0)
        point=place(point.x,point.bottom,width,height)
        bed?.classList.toggle('target',!!held && surface===cushion)
        dish?.classList.toggle('target',!!held && surface===bowl)
      }

      const meal=bowl && eaten!==undefined ? mealStep(point,bowl,end,eaten,dt,reducedMotion) : null
      if (meal) {
        if (meal.action==='walk') distance+=Math.abs(meal.point.x-point.x)
        point=meal.point
        facing=meal.facing
        eaten=meal.eaten
        if (meal.action==='happy') {
          eaten=undefined
          direction=-1
          react('happy',now)
        }
      } else if (hello && !current.playing && !drag && !falling && reaction!=='land') react(hello,now)
      if (dish) {
        const food=eaten===undefined || eaten>=2000 ? 'empty' : eaten>=1100 ? 'low' : 'full'
        if (dish.dataset.food!==food) dish.dataset.food=food
        const busy=String(eaten!==undefined)
        if (dish.ariaDisabled!==busy) dish.ariaDisabled=busy
      }
      const dx=pointer?pointer.clientX-bounds.left-point.x-size/2:0
      const dy=pointer?pointer.clientY-bounds.bottom+point.bottom+size/2:0
      const near=!!pointer && Math.hypot(dx,dy)<size*1.6
      const still=reducedMotion || point.bottom>0 || !!drag || end<=0 || pet.matches(':focus-visible')
      const idle=now-active
      if (!room && !meal && !still && !near && !reaction && !falling && idle<60_000) {
        outing.duration-=dt
        if (outing.duration<=0) outing=nextOuting(outing.action)
      }
      const next=meal?.action??pose({room,playing:current.playing,still,near,carried:!!held,falling:!!falling,idle,outing:outing.action,reaction})
      if (action!==next) {
        action=next
        since=now
        distance=0
      }
      if (action==='walk' && !meal) {
        const step=walk(point.x,direction,end,dt*.032)
        distance+=Math.abs(step.x-point.x)
        point.x=step.x
        facing=direction
        if (step.direction!==direction) outing={action:'sit',duration:1200}
        direction=step.direction
      }
      if (shadow) {
        position.current=point
        pet.style.transform=translate(point)
        const gap=surface?Math.max(0,point.bottom-surface.bottom):0
        shadow.style.transform=translate(surface??point)+' scaleX('+Math.max(.5,1-gap/450)+')'
        shadow.style.opacity=String(Math.max(.4,1-gap/350))
      } else pet.style.transform=''
      const tick=meal?.action==='eat' ? (reducedMotion?4:Math.floor(meal.eaten/100)) :
        reducedMotion?0:action==='walk'?Math.floor(distance/(meal?5:2)):Math.floor((now-since)/100)
      const attentive=near && !reducedMotion && (action==='sit'||action==='happy'||action==='love')
      const look=held && !reducedMotion && now<swingUntil ? swing :
        attentive && Math.abs(dx)>12 ? facing*Math.sign(dx) : 0
      const nod=attentive && dy>12 ? 2 : 0
      canvas.style.transform=facing<0?'scaleX(-1)':''
      const key=`${action} ${look} ${nod} ${action==='sleep'?Math.floor(tick/12):tick}`
      if (key===lastFrame) return
      lastFrame=key
      const pixels=frame(action,tick,look,nod)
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
      if (room || drag || !event.isPrimary || event.button!==0) return
      const rect=pet.getBoundingClientRect()
      drag={id:event.pointerId,left:event.clientX-rect.left,top:event.clientY-rect.top,
        x:event.clientX,y:event.clientY,travel:0,at:performance.now(),cursor:event,caught:!!falling}
      moved=false
      pet.setPointerCapture(event.pointerId)
      if (falling) render()
    }
    function move(event:PointerEvent) {
      wake()
      pointer=event.pointerType==='touch'?undefined:event
      if (!drag || drag.id!==event.pointerId) return
      drag.cursor=event
      render()
    }
    function release(event:PointerEvent) {
      if (event.pointerId!==drag?.id) return
      drag=undefined
      if (moved && position.current) {
        wake()
        falling={from:position.current,start:active}
        render()
      }
    }
    function stroke(event:MouseEvent) {
      if (moved && event.detail) return
      wake()
      eaten=undefined
      react(active-lastStroke<=1500?'love':'happy',active)
      lastStroke=active
      render()
    }
    const controller=new AbortController()
    const options={signal:controller.signal}
    dish?.addEventListener('click',feed,options)
    pet.addEventListener('pointerdown',down,options)
    pet.addEventListener('lostpointercapture',release,options)
    pet.addEventListener('click',stroke,options)
    window.addEventListener('pointermove',move,options)
    window.addEventListener('pointerout',event=>{if (!event.relatedTarget) pointer=undefined},options)
    window.addEventListener('pointerdown',wake,options)
    window.addEventListener('keydown',wake,options)
    window.addEventListener('scroll',wake,{...options,capture:true})
    let timer:number
    function animate() {
      render()
      timer=window.setTimeout(animate,falling||drag?16:action==='walk'?32:100)
    }
    animate()
    return ()=>{ controller.abort(); window.clearTimeout(timer) }
  },[room])

  return <div className={room?'puppyDock':'puppyRun'}>
    {!room && <><div className="puppyBed"/><div className="puppyShadow"/></>}
    <button ref={button} className="puppy" aria-label="Погладить щенка">
      <canvas width="80" height="80" aria-hidden="true"/>
    </button>
    {!room && <button className="puppyBowl" aria-label="Покормить щенка" title="Покормить щенка"/>}
  </div>
}
