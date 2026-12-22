import { useState, type ReactNode } from 'react'
import { ChevronRight, Download, History, Library, Link2, Pencil, Search } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { Dialog } from '../ui/Dialog'
import { Lobby } from '../room/Lobby'
import { Downloads } from '../downloads/Downloads'
import { Home } from './Home'
import { Storage } from './Storage'

const tabs = [
  { title:'Медиатека', icon:Library },
  { title:'Загрузки', icon:Download },
  { title:'История', icon:History },
]

type Props = {
  room: Snapshot
  revision: number
  previews: boolean
  upload: ReactNode
  create: (name:string)=>void
  refresh: ()=>void
  select: (id:string,resume?:boolean)=>void
  link: ()=>void
}

export function Dashboard({room,revision,previews,upload,create,refresh,select,link}:Props) {
  const [tab,setTab]=useState(0)
  const [rooms,showRooms]=useState(false)
  const [search,showSearch]=useState(false)
  const name=localStorage.getItem('viewerName') || 'Профиль'
  return <div className="dashboard">
    <aside className="navigation">
      <a className="brand" href="#/" onClick={()=>setTab(0)}><img src="/owl44.svg" alt=""/>sofaTV</a>
      <nav>{tabs.map(({title,icon:Icon},index)=>
        <button key={title} aria-current={index===tab?'page':undefined} onClick={()=>setTab(index)}>
          <Icon size={18}/>{title}
        </button>)}</nav>
      <Storage revision={revision}/>
      <a className="profile" href="#/settings" aria-label="Настройки профиля">
        <b>{name[0].toUpperCase()}</b><span className="title">{name}</span><Pencil size={15}/>
      </a>
    </aside>
    <div className="shelf">
      <div className="shelfHeading">
        <h1>{tabs[tab].title}</h1>
        <button onClick={()=>showRooms(true)}><i className="online"/>Комнаты<ChevronRight size={16}/></button>
        {!tab && <button aria-label="Поиск" aria-pressed={search} onClick={()=>showSearch(!search)}><Search size={20}/></button>}
      </div>
      {rooms && <Dialog title="Комнаты" close={()=>showRooms(false)}>
        <Lobby rooms={room.rooms} create={create}/>
      </Dialog>}
      {tab!==2 && <div className="quick">
        <Downloads page={tab===1}/>
        {!tab && <>
          <button onClick={link}><Link2 size={18}/>Открыть ссылку</button>
          {upload}
        </>}
      </div>}
      {tab!==1 && <Home room={room} select={select} previews={previews} refresh={refresh}
        searching={search} historyOnly={tab===2}/>}
    </div>
  </div>
}
