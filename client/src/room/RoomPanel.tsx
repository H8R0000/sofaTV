import { useEffect, useRef } from 'react'
import { MessageCircle, Send, Users } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { Splitter } from './Splitter'
import { Avatar } from '../app/Appearance'

export function RoomPanel({room,send,people}:{room:Snapshot,send:(message:object)=>void,people:(node:HTMLDivElement|null)=>void}) {
  const box=useRef<HTMLDivElement>(null)
  const latest=room.chat.at(-1)?.id ?? 0
  useEffect(()=>{
    if (box.current) box.current.scrollTop=box.current.scrollHeight
  },[latest])
  return <aside className={room.voice.length?'roomPanel':'roomPanel chatOnly'}>
    <section className="peopleCard">
      <h2><Users size={17}/>В звонке <span>{room.voice.length}</span></h2>
      <div className="roomDevices" ref={people}/>
    </section>
    <Splitter pane="chat"/>
    <section className="chatCard">
      <h2><MessageCircle size={17}/>Чат</h2>
      <div className="chatLog" role="log" ref={box}>
        {room.chat.map(line=><p key={line.id}>
          <Avatar id={line.avatar} name={line.name}/>
          <span><strong>{line.name}</strong> {line.text}</span>
        </p>)}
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
