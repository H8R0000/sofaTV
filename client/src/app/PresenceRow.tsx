import { useId, useState } from 'react'
import { Phone, Users } from 'lucide-react'
import type { Presence, Snapshot } from '../../../shared/playback.ts'
import { CallButton, type Dial } from '../room/CallInvite'
import { canDial, presenceLabel } from '../room/room.ts'
import { Avatar } from './Appearance'

export type ProfileActions={
  dial:Dial
  originalName:(id:string)=>string|undefined
  rename:(id:string,name:string)=>void
}

export function PresenceHeading({label,count}:{label:string,count:number}) {
  return <h2 className="presenceHeading"><Users size={17}/>{label}<span>{count}</span></h2>
}

export function PresenceRow({room,person,movie,actions,compact=false,inRoom=false}:{
  room:Snapshot,person:Presence,movie?:string,actions:ProfileActions,compact?:boolean,inRoom?:boolean
}) {
  const menu=useId()
  const [draft,setDraft]=useState<string|null>(null)
  const me=person.id===(room.profileId ?? room.self)
  const label=presenceLabel(person.status,person.watching,movie)
  const title=person.name+(me?' (вы)':'')+' · '+label
  const identity=<>
    <Avatar id={person.avatar} name={person.name}><i data-status={person.status}/></Avatar>
    {!compact && <span className="presenceName">
      <strong>{person.name}{me && <em>вы</em>}</strong>
      {person.status!=='offline' && <small>{label}</small>}
    </span>}
  </>
  const original=draft===null ? undefined : actions.originalName(person.id)
  return <div className={inRoom?'member presenceRow':'presenceRow'}>
    {me ? <a className="presenceProfile" href="#/settings" title={title} aria-label={'Мой профиль · '+person.name}>
      {identity}
    </a> : <>
      <button className="presenceProfile" popoverTarget={menu} title={title} aria-label={title}>{identity}</button>
      <div id={menu} popover="auto" className="profileCard" onBeforeToggle={event=>{
        if (event.newState==='closed') return setDraft(null)
        const card=event.currentTarget
        const row=card.previousElementSibling!.getBoundingClientRect()
        card.style.right=Math.max(8,Math.min(innerWidth-308,innerWidth-row.right))+'px'
        const above=row.bottom+200>innerHeight && row.top-30>innerHeight-row.bottom
        card.style.top=above?'auto':row.bottom+6+'px'
        card.style.bottom=above?innerHeight-row.top+6+'px':'auto'
        card.style.maxHeight=(above?row.top-44:innerHeight-row.bottom-14)+'px'
        setDraft(person.name===actions.originalName(person.id)?'':person.name)
      }}>
        {draft!==null && <>
          <div className="row">
            <Avatar id={person.avatar} name={person.name}/>
            <strong>{original}</strong>
            {canDial(room,person) && <button onClick={event=>{
              event.currentTarget.closest<HTMLElement>('[popover]')!.hidePopover()
              actions.dial(person.id)
            }}><Phone size={16}/>Позвонить</button>}
          </div>
          <form className="editName" onSubmit={event=>{
            event.preventDefault()
            actions.rename(person.id,draft.trim()===original?'':draft)
            event.currentTarget.closest<HTMLElement>('[popover]')!.hidePopover()
          }}>
            <label htmlFor={menu+'-name'}>Имя для меня</label>
            <input id={menu+'-name'} type="search" autoComplete="off" maxLength={24}
              placeholder={original} value={draft} onChange={event=>setDraft(event.target.value)}/>
            <button className="primary">Сохранить</button>
          </form>
        </>}
      </div>
    </>}
    {!compact && <CallButton room={room} person={person} dial={actions.dial}/>}
    {!inRoom && !compact && !me && person.watching && <a className="joinMovie" href="#/room/main">Присоединиться</a>}
  </div>
}
