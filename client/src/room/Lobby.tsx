import { useState } from 'react'
import { ArrowUpRight, Plus, Users, X } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'

export function Lobby({rooms,create}:{rooms:Snapshot['rooms'],create:(name:string)=>void}) {
  const [editing,setEditing]=useState(false)
  return <section className="lobby">
    <div className="lobbyHeading">
      <h1>Комнаты</h1>
      {!editing && <button className="primary" onClick={()=>setEditing(true)}><Plus size={18}/>Создать комнату</button>}
    </div>
    {editing && <form className="linkForm" onSubmit={event=>{
      event.preventDefault()
      create(String(new FormData(event.currentTarget).get('name')).trim())
    }}>
      <input name="name" aria-label="Название комнаты" placeholder="Название комнаты" required maxLength={40}
        autoFocus onKeyDown={e=>{if(e.key==='Escape')setEditing(false)}}/>
      <button className="primary">Создать</button>
      <button type="button" aria-label="Отмена" onClick={()=>setEditing(false)}><X size={18}/></button>
    </form>}
    <div className="roomGrid">
      {rooms.map(r=><a key={r.id} className="roomCard" href={'#/room/'+r.id}>
        <div><Users size={16}/>{r.count ? r.count+' онлайн' : 'Пусто'}<ArrowUpRight size={22}/></div>
        <h2>{r.name}</h2>
      </a>)}
    </div>
  </section>
}
