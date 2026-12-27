import { useEffect, useState } from 'react'
import { Headphones, Phone, PhoneOff } from 'lucide-react'
import type { Presence, Snapshot } from '../../../shared/playback.ts'
import { IconButton } from '../ui/IconButton'
import { Avatar } from '../app/Appearance'
import { Dialog } from '../ui/Dialog'
import { callingElsewhere, canDial, dialTargets } from './room.ts'

export type Dial=(profileId:string)=>void

export function CallButton({room,person,dial}:{room:Snapshot,person:Presence,dial:Dial}) {
  if (!canDial(room,person)) return null
  return <IconButton className="dial" label={'Позвонить · '+person.name} onClick={()=>dial(person.id)}>
    <Phone size={17}/>
  </IconButton>
}

export function HomeVoice({room,busy,join,hangUp,dial}:{
  room:Snapshot,busy:boolean,join:()=>void,hangUp:()=>void,dial:Dial
}) {
  const [choosing,setChoosing]=useState(false)
  const joined=room.voice.includes(room.self)
  const partner=room.voice.some(id=>id!==room.self)
  const targets=dialTargets(room)
  const hint=targets.length===1 ? 'Позвонить · '+targets[0].name : targets.length ? 'Выбрать собеседника' : 'Никого нет в сети'
  if (callingElsewhere(room)) return <small>Вы уже в звонке в другом окне</small>
  if (!joined && room.voice.length>=2) return <small>В звонке двое</small>
  return <>
    <button className={joined?'homeLeave':'homeJoin'} disabled={busy} onClick={joined?hangUp:join}>
      {joined?<PhoneOff size={18}/>:<Headphones size={19}/>}
      {joined?'Отключиться':busy?'Подключение…':'Войти в комнату'}
    </button>
    {!partner && room.invitation===null && <button className="homeDial" disabled={busy || !targets.length}
      title={hint} onClick={()=>targets.length===1 ? dial(targets[0].id) : setChoosing(true)}>
      <Phone size={18}/>Позвонить
    </button>}
    {choosing && <Dialog title="Кому позвонить?" close={()=>setChoosing(false)}>
      {!targets.length && <p>Нет доступных собеседников</p>}
      {targets.map(person=><button key={person.id} className="pickRow" onClick={()=>{
        setChoosing(false)
        dial(person.id)
      }}>
        <Avatar id={person.avatar} name={person.name}/>{person.name}
      </button>)}
    </Dialog>}
  </>
}

// Короткий сигнал входящего вызова. Браузер может блокировать звук до первого клика.
function ring() {
  if (!window.AudioContext) return
  let audio:AudioContext
  try { audio=new AudioContext() } catch { return }
  function pulse() {
    if (audio.state!=='running') return
    for (const delay of [0,.28]) {
      const tone=audio.createOscillator()
      const volume=audio.createGain()
      const start=audio.currentTime+delay
      tone.frequency.value=620
      volume.gain.setValueAtTime(0,start)
      volume.gain.linearRampToValueAtTime(.055,start+.02)
      volume.gain.exponentialRampToValueAtTime(.0001,start+.23)
      tone.connect(volume).connect(audio.destination)
      tone.start(start)
      tone.stop(start+.24)
    }
  }
  void audio.resume().then(pulse).catch(()=>{})
  const timer=setInterval(pulse,3200)
  return ()=>{clearInterval(timer);void audio.close()}
}

export function CallNotice({room,call,busy,accept,dismiss}:{
  room:Snapshot,call:NonNullable<Snapshot['invitation']>,busy:boolean,
  accept:(id:string)=>void,dismiss:(id:string)=>void
}) {
  const incoming=call.to===room.profileId
  const person=room.presence?.find(p=>incoming ? p.callId===call.from : p.id===call.to)
  useEffect(()=>{
    if (incoming && !busy) return ring()
  },[incoming,busy])
  return <div className="callNotice" role="region" aria-label={incoming?'Входящий звонок':'Исходящий звонок'}>
    <div role="status">
      <Avatar id={person?.avatar} name={person?.name ?? 'Зритель'}/>
      <strong>{person?.name ?? 'Зритель'}</strong>
      <small>{incoming ? 'Входящий звонок' : 'Вызываем…'}</small>
    </div>
    {incoming && <button className="answer" disabled={busy} onClick={()=>accept(call.id)}>
      <Phone size={16}/>{busy?'Подключение…':'Ответить'}
    </button>}
    <button onClick={()=>dismiss(call.id)}><PhoneOff size={16}/>{incoming?'Отклонить':'Отменить'}</button>
  </div>
}
