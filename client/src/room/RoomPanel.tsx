import { useEffect, useRef } from 'react'
import { MessageCircle, Send, Users } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { Voice, type Signal } from './Voice'
import { Splitter } from './Splitter'

export function RoomPanel({room,send,signal}:{room:Snapshot,send:(message:object)=>void,signal:Signal|null}) {
  const box=useRef<HTMLDivElement>(null)
  const latest=room.chat.at(-1)?.id ?? 0
  useEffect(()=>{
    if (box.current) box.current.scrollTop=box.current.scrollHeight
  },[latest])
  return <aside className="roomPanel">
    <section className="peopleCard">
      <h2><Users size={17}/>Участники <span>{room.viewers}</span></h2>
      <Voice room={room} send={send} signal={signal}/>
    </section>
    <Splitter pane="chat"/>
    <section className="chatCard">
      <h2><MessageCircle size={17}/>Чат</h2>
      <div className="chatLog" role="log" ref={box}>
        {room.chat.map(line=><p key={line.id}><strong>{line.name}</strong> {line.text}</p>)}
      </div>
      <form className="linkForm" onSubmit={e=>{
        e.preventDefault()
        const text=String(new FormData(e.currentTarget).get('text')).trim()
        if(text) send({type:'chat',text})
        e.currentTarget.reset()
      }}>
        <input aria-label="Сообщение" name="text" maxLength={500} placeholder="Сообщение" autoComplete="off"/>
        <button className="primary" aria-label="Отправить"><Send size={16}/></button>
      </form>
    </section>
  </aside>
}
