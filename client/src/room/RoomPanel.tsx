import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown, MessageCircle, Send, Users } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { Splitter } from './Splitter'
import { Avatar } from '../app/Appearance'
import { roomPeople, presenceLabel } from './room.ts'
import { CallButton, type Dial } from './CallInvite'

export function RoomPanel({room,send,people,dial}:{room:Snapshot,send:(message:object)=>void,people:(node:HTMLDivElement|null)=>void,dial:Dial}) {
  const roster=room.presence && roomPeople(room.presence)
  const movie=room.movies.find(m=>m.id===room.current)
  return <aside className="roomPanel">
    <section className="peopleCard">
      <h2><Users size={17}/>{roster?'В сети':'В звонке'} <span>{roster?.count ?? room.voice.length}</span></h2>
      <div className="roomDevices" ref={people}/>
      {roster?.online.map(person=>{
        const label=presenceLabel(person.status,person.watching,movie?.title)
        return <div key={person.id} className="member presenceRow" title={person.name+' · '+label}>
          <Avatar id={person.avatar} name={person.name}><i data-status={person.status}/></Avatar>
          <div><strong>{person.name}{person.id===room.profileId && <em>вы</em>}</strong>
            <small>{label}</small>
          </div>
          <CallButton room={room} person={person} dial={dial}/>
        </div>
      })}
    </section>
    <Splitter pane="chat"/>
    <Chat key={room.roomId} lines={room.chat} self={room.self} send={send}/>
  </aside>
}

function Chat({lines,self,send}:{lines:Snapshot['chat'],self:string,send:(message:object)=>void}) {
  const box=useRef<HTMLDivElement>(null)
  const following=useRef(true)
  const last=lines.at(-1)
  const latest=last?.id ?? 0
  const previous=useRef(latest)
  const [read,setRead]=useState(latest)
  const unread=lines.filter(line=>line.id>read).length
  function toLatest() {
    const el=box.current!
    following.current=true
    el.scrollTop=el.scrollHeight
    setRead(latest)
  }
  useLayoutEffect(()=>{
    const from=previous.current
    const isNew=latest>from
    previous.current=latest
    if (!following.current && isNew && !lines.some(line=>line.id>from && line.author===self)) return
    toLatest()
    if (isNew && matchMedia('(prefers-reduced-motion:no-preference)').matches) {
      box.current!.lastElementChild?.animate([{opacity:0,translate:'0 4px'},{opacity:1,translate:'0 0'}],{duration:150,easing:'ease-out'})
    }
  },[latest])
  useLayoutEffect(()=>{
    const el=box.current!
    const observer=new ResizeObserver(()=>{
      if (following.current && el.clientHeight) el.scrollTop=el.scrollHeight
    })
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  return <section className="chatCard">
      <div className="chatHeader">
        <h2><MessageCircle size={17}/>Чат</h2>
        {unread>0 && <button className="chatNew" aria-label={'К новым сообщениям · '+unread} onClick={toLatest}>
          <ArrowDown size={14}/>Новые · {unread}
        </button>}
      </div>
      <div className="chatLog" role="log" ref={box} onScroll={e=>{
        const el=e.currentTarget
        if (!el.clientHeight) return
        following.current=el.scrollHeight-el.scrollTop-el.clientHeight<=8
        if (following.current) setRead(latest)
      }}>
        {lines.map(line=><p key={line.id}>
          <Avatar id={line.avatar} name={line.name}/>
          <span><strong>{line.name}</strong> {line.text}</span>
        </p>)}
      </div>
      <form className="linkForm" onSubmit={e=>{
        e.preventDefault()
        const text=String(new FormData(e.currentTarget).get('text')).trim()
        if(text) {
          send({type:'chat',text})
          if (matchMedia('(prefers-reduced-motion:no-preference)').matches) {
            e.currentTarget.querySelector('button')!.animate([{scale:'.93'},{scale:'1'}],{duration:140,easing:'ease-out'})
          }
        }
        e.currentTarget.reset()
      }}>
        <input aria-label="Сообщение" name="text" maxLength={500} placeholder="Сообщение" autoComplete="off"/>
        <button className="primary" aria-label="Отправить"><Send size={16}/></button>
      </form>
    </section>
}
