import { useLayoutEffect, useRef, useState } from 'react'
import { PanelRightClose, PanelRightOpen } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { couchScene, presenceLabel } from '../room/room.ts'
import { Splitter } from '../room/Splitter'
import { animateLake } from './lake.ts'
import { Avatar } from './Appearance'
import { IconButton } from '../ui/IconButton'
import { CallButton, type Dial } from '../room/CallInvite'

function People({room,compact=false,dial}:{room:Snapshot,compact?:boolean,dial:Dial}) {
  const movie=room.movies.find(m=>m.id===room.current)
  const people=room.presence ?? []
  return [false,true].map(offline=>{
    const group=people.filter(p=>(p.status==='offline')===offline)
    if (!group.length) return null
    return <section key={String(offline)} className={offline?'absent':''}>
      {!compact && <h2>{offline?'Не в сети':'В сети'} <span>{group.length}</span></h2>}
      {group.map(person=>{
        const me=person.id===room.profileId
        const label=presenceLabel(person.status,person.watching,movie?.title)
        const title=person.name+(me?' (вы)':'')+' · '+label
        return <div key={person.id} className="presenceRow" title={title}>
          <Avatar id={person.avatar} name={person.name}><i data-status={person.status}/></Avatar>
          {compact ? <span className="presenceHidden">{title}</span> : <div>
            <strong>{person.name}{me && <em>вы</em>}</strong>
            {!offline && <small>{label}</small>}
            {!me && person.watching && <a href="#/room/main">Присоединиться</a>}
          </div>}
          {!compact && <CallButton room={room} person={person} dial={dial}/>}
        </div>
      })}
    </section>
  })
}

function Lake({room}:{room:Snapshot}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const scene=couchScene(room.presence ?? [])
  useLayoutEffect(()=>animateLake(canvas.current!,scene),[scene])
  return <canvas className="lake" width="264" height="116" aria-hidden="true" ref={canvas}/>
}

export function PresencePanel({room,library,dial}:{room:Snapshot,library:boolean,dial:Dial}) {
  const panel=useRef<HTMLElement>(null)
  useLayoutEffect(()=>{
    const list=panel.current!
    const workspace=list.parentElement!.querySelector<HTMLElement>(':scope > .workspace')!
    const timers=new Map<HTMLElement,number>()
    function show(event:Event) {
      const el=event.currentTarget as HTMLElement
      el.classList.add('scrolling')
      clearTimeout(timers.get(el))
      timers.set(el,window.setTimeout(()=>el.classList.remove('scrolling'),800))
    }
    workspace.addEventListener('scroll',show)
    list.addEventListener('scroll',show)
    return ()=>{
      workspace.removeEventListener('scroll',show)
      list.removeEventListener('scroll',show)
      timers.forEach((timer,el)=>{clearTimeout(timer);el.classList.remove('scrolling')})
    }
  },[])
  const [compact,setCompact]=useState(()=>localStorage.getItem('compactPresence')==='1')
  const toggle=compact?'Развернуть список участников':'Свернуть список участников'
  return <>
    {!compact && <Splitter pane="sidebar"/>}
    <aside ref={panel} aria-label="Участники" className={'presence presencePanel'+(compact?' folded':'')}>
      {library && !compact && <Lake room={room}/>}
      <IconButton aria-expanded={!compact} label={toggle} onClick={()=>{
        localStorage.setItem('compactPresence',compact?'0':'1')
        setCompact(!compact)
      }}>{compact?<PanelRightOpen size={18}/>:<PanelRightClose size={18}/>}</IconButton>
      <People room={room} compact={compact} dial={dial}/>
    </aside>
  </>
}
