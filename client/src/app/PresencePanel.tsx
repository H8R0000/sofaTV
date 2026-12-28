import { useLayoutEffect, useRef, useState } from 'react'
import { PanelRightClose, PanelRightOpen } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { Splitter } from '../room/Splitter'
import { IconButton } from '../ui/IconButton'
import { PresenceHeading, PresenceRow, type ProfileActions } from './PresenceRow'

function People({room,compact,actions}:{room:Snapshot,compact:boolean,actions:ProfileActions}) {
  const movie=room.movies.find(m=>m.id===room.current)
  const people=room.presence ?? []
  return [false,true].map(offline=>{
    const group=people.filter(p=>(p.status==='offline')===offline)
    if (!group.length) return null
    return <section key={String(offline)} className={offline?'absent':''}>
      {!compact && <PresenceHeading label={offline?'Не в сети':'В сети'} count={group.length}/>}
      {group.map(person=><PresenceRow key={person.id} room={room} person={person}
        movie={movie?.title} compact={compact} actions={actions}/>)}
    </section>
  })
}

export function PresencePanel({room,actions}:{room:Snapshot,actions:ProfileActions}) {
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
      <IconButton aria-expanded={!compact} label={toggle} onClick={()=>{
        localStorage.setItem('compactPresence',compact?'0':'1')
        setCompact(!compact)
      }}>{compact?<PanelRightOpen size={18}/>:<PanelRightClose size={18}/>}</IconButton>
      <People room={room} compact={compact} actions={actions}/>
    </aside>
  </>
}
