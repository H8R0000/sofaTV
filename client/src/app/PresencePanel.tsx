import { useLayoutEffect, useRef, useState } from 'react'
import { PanelRightClose, PanelRightOpen } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { couchScene, presenceLabel, sidebarWidth } from '../room/room.ts'
import { animateLake } from './lake.ts'
import { Avatar } from './Appearance'

function People({room,compact=false}:{room:Snapshot,compact?:boolean}) {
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

export function PresencePanel({room,library}:{room:Snapshot,library:boolean}) {
  const panel=useRef<HTMLElement>(null)
  useLayoutEffect(()=>{
    const layout=panel.current!.parentElement!
    const nav=layout.querySelector<HTMLElement>('.navigation')!
    const update=()=>{
      const width=sidebarWidth(layout.clientWidth-nav.offsetWidth,Number(localStorage.getItem('sofaTV.sidebar')))
      layout.style.setProperty('--presence-width',width+1+'px')
    }
    update()
    const observer=new ResizeObserver(update)
    observer.observe(layout)
    observer.observe(nav)
    return ()=>observer.disconnect()
  },[])
  const [compact,setCompact]=useState(()=>localStorage.getItem('compactPresence')==='1')
  const toggle=compact?'Развернуть список участников':'Свернуть список участников'
  return <aside ref={panel} aria-label="Участники" className={'presence presencePanel'+(compact?' folded':'')}>
    {library && !compact && <Lake room={room}/>}
    <button aria-expanded={!compact} title={toggle} aria-label={toggle} onClick={()=>{
      localStorage.setItem('compactPresence',compact?'0':'1')
      setCompact(!compact)
    }}>{compact?<PanelRightOpen size={18}/>:<PanelRightClose size={18}/>}</button>
    <People room={room} compact={compact}/>
  </aside>
}
