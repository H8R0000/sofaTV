import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Download, Library, MonitorUp, PanelLeftClose, PanelLeftOpen, Settings, Volume2 } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { Voice, type Signal } from '../room/Voice'
import { callingElsewhere, canJoinCall } from '../room/room.ts'
import { Avatar } from './Appearance'
import { Puppy } from '../puppy/Puppy'
import { IconButton } from '../ui/IconButton'
import { Splitter } from '../room/Splitter'

const emptyCalls=[
  ['😔','Тут пусто…'],
  ['🥺','Тебя тут не хватает'],
  ['😿','Диван скучает'],
  ['😢','Попкорну одиноко']
]
const previous=localStorage.getItem('lastEmptyCall')
const choices=emptyCalls.filter(([,text])=>text!==previous)
const [emoji,emptyCall]=choices[Math.floor(Math.random()*choices.length)]
localStorage.setItem('lastEmptyCall',emptyCall)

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
  const nav=useRef<HTMLElement>(null)
  useLayoutEffect(()=>{
    const menu=nav.current!
    const active=menu.querySelector<HTMLElement>('a[aria-current]')
    if (!active) return
    const align=()=>{
      menu.style.setProperty('--marker-y',active.offsetTop+'px')
      menu.style.setProperty('--marker-height',active.offsetHeight+'px')
    }
    align()
    const observer=new ResizeObserver(align)
    observer.observe(menu)
    return ()=>observer.disconnect()
  },[tab,collapsed])
  useEffect(()=>{
    if (!mobileOpen) return
    const close=(e:KeyboardEvent)=>{if (e.key==='Escape') setMobileOpen(false)}
    window.addEventListener('keydown',close)
    return ()=>window.removeEventListener('keydown',close)
  },[mobileOpen])
  const me=room.members.indexOf(room.self)
  const name=room.names[me] || 'Профиль'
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
        <a className="brand" href="#/">SofaTV</a>
        <IconButton label={toggle} aria-expanded={!collapsed} onClick={resize}>
          {collapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}
        </IconButton>
      </div>
      <div className="navScroll">
        <nav ref={nav}>{links.map(({id,title,icon:Icon,path})=>
          <a key={id} href={'#/'+path} aria-label={title} aria-current={tab===id?'page':id==='library' && tab==='history'?'location':undefined}
            title={id==='room' && canJoinCall(room.voice,room.self,false,callingElsewhere(room))?'Комната · Двойной щелчок для входа в звонок':title}
            onDoubleClick={id==='room'?()=>joinButton.current?.click():undefined}>
            {id==='room' && room.presenter?<MonitorUp className="sharing" size={19}/>:<Icon size={19}/>}<span>{title}</span>
            {id==='room' && room.voice.length>0 && <small title="В звонке">{room.voice.length}</small>}
          </a>
        )}</nav>
        <div className="navVoice" ref={setRoster}>
          {room.voice.length===0 && <small className="emptyCall" title={collapsed?emptyCall:undefined}>
            <span aria-hidden="true">{emoji}</span>
            <span>{emptyCall}</span>
          </small>}
        </div>
        <Puppy room={tab==='room'} playing={tab==='room' && (!!room.presenter || (!!room.current && room.state.playing))}
          company={room.voice.includes(room.self) && room.voice.length>1 ? 'call' :
            room.presence?.some(p=>p.id!==(room.profileId??room.self) && p.status!=='offline') ? 'pair' : 'alone'}/>
      </div>
      <Voice room={room} signal={signal} send={send} roster={roster} people={people} stage={stage} joinButton={joinButton}/>
      <div className="profileBar">
        <a className="profile" href="#/settings" aria-label={'Профиль · '+name} title={name}
          aria-current={tab==='settings'?'page':undefined}>
          <Avatar id={room.avatars?.[me]} name={name}/>
          <span className="title">{name}</span>
          <Settings size={19} aria-hidden="true"/>
        </a>
        <IconButton data-settings className="gear" label="Настройки приложения">
          <Settings size={19}/>
        </IconButton>
      </div>
    </aside>
    {!small && !collapsed && <Splitter pane="sidebar" navigation/>}
  </>
}
