import { useEffect, useRef, useState } from 'react'
import { Download, Library, MonitorUp, PanelLeftClose, PanelLeftOpen, Pencil, Volume2 } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { Voice, type Signal } from '../room/Voice'
import { roomLabel, callingElsewhere, canJoinCall } from '../room/room.ts'
import { Avatar } from './Appearance'
import { Puppy } from '../puppy/Puppy'

const links=[
  {id:'library',title:'Медиатека',icon:Library,path:''},
  {id:'downloads',title:'Загрузки',icon:Download,path:'downloads'},
  {id:'room',title:'Комната',icon:Volume2,path:'room/main'}
]

type Props={
  tab:string,room:Snapshot,people:HTMLElement|null,stage:HTMLElement|null,
  send:(message:object)=>void,signal:Signal|null
}

export function Navigation({tab,room,people,stage,send,signal}:Props) {
  const [compact,setCompact]=useState(()=>localStorage.getItem('compactMenu')==='1')
  const [mobileOpen,setMobileOpen]=useState(false)
  const joinButton=useRef<HTMLButtonElement>(null)
  const [roster,setRoster]=useState<HTMLDivElement|null>(null)
  const [small,setSmall]=useState(()=>matchMedia('(max-width: 890px)').matches)
  useEffect(()=>{
    const media=matchMedia('(max-width: 890px)')
    const update=()=>{setSmall(media.matches);setMobileOpen(false)}
    media.addEventListener('change',update)
    return ()=>media.removeEventListener('change',update)
  },[])
  const collapsed=small?!mobileOpen:compact
  const name=room.names[room.members.indexOf(room.self)] || 'Профиль'
  const toggle=collapsed?'Развернуть меню':'Свернуть меню'
  function resize() {
    if (small) setMobileOpen(!mobileOpen)
    else {
      localStorage.setItem('compactMenu',compact?'0':'1')
      setCompact(!compact)
    }
  }
  return <>
    {small && mobileOpen && <button className="navShade" aria-label="Закрыть меню" onClick={resize}/>}
    <aside className={'navigation'+(collapsed?' compact':'')} onClick={event=>{
      if ((event.target as Element).closest('a')) setMobileOpen(false)
    }}>
      <div className="navHead">
        <a className="brand" href="#/">sofaTV</a>
        <button title={toggle} aria-label={toggle} aria-expanded={!collapsed} onClick={resize}>
          {collapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}
        </button>
      </div>
      <div className="navScroll">
        <nav>{links.map(({id,title,icon:Icon,path})=>
          <a key={id} href={'#/'+path} aria-label={title} aria-current={tab===id?'page':id==='library' && tab==='history'?'location':undefined}
            title={id==='room' && canJoinCall(room.voice,room.self,false,callingElsewhere(room))?'Комната · Двойной щелчок для входа в звонок':title}
            onDoubleClick={id==='room'?()=>joinButton.current?.click():undefined}>
            {id==='room' && room.presenter?<MonitorUp className="sharing" size={19}/>:<Icon size={19}/>}<span>{title}</span>
            {id==='room' && room.voice.length>0 && <small title="В звонке">{room.voice.length}</small>}
          </a>
        )}</nav>
        <div className="navVoice" ref={setRoster}/>
        <Puppy room={tab==='room'} playing={tab==='room' && (!!room.presenter || (!!room.current && room.state.playing))}/>
      </div>
      <Voice room={room} signal={signal} send={send} roster={roster} people={people} stage={stage} joinButton={joinButton}/>
      <a className="profile" href="#/settings" aria-label="Настройки профиля" title="Настройки профиля">
        <Avatar id={room.avatars?.[room.members.indexOf(room.self)]} name={name}/>
        <span className="title">{name}<small>{roomLabel(location.hostname)}</small></span><Pencil size={15}/>
      </a>
    </aside>
  </>
}
