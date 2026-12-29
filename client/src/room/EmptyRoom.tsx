import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link2, Play } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { changeAmbience, initialAmbience, type RoomItem } from '../../../shared/ambience.ts'
import { animateScene } from '../app/lake.ts'
import { IconButton } from '../ui/IconButton.tsx'
import { couchScene } from './room.ts'
import { drawLivingRoom, reactionDuration, type OwlAction, type OwlEvent } from './livingRoom.ts'

function area(x:number,y:number,w:number,h:number) {
  return {left:x/208*100+'%',top:y/124*100+'%',width:w/208*100+'%',height:h/124*100+'%'}
}

export function EmptyRoom({room,send,link,progress,voicePanel}:{
  room:Snapshot,send:(message:object)=>void,link:()=>void,progress:number|null,voicePanel:(node:HTMLDivElement|null)=>void
}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const winter=document.documentElement.dataset.theme==='snow'
  const owlTop=winter?52:57
  const scene=couchScene(room.presence ?? [],'room')
  const pair=scene==='pair' || scene==='call'
  const transition=useRef<{from:typeof scene,to:typeof scene,start:number}>({from:scene,to:scene,start:0})
  const [local,setLocal]=useState(initialAmbience)
  const {lamp,weather,garland}=room.ambience ?? local
  const [action,setAction]=useState<OwlEvent>()
  const nextOwl=useRef(false)
  function change(item:RoomItem) {
    if(room.ambience)send({type:'ambience',item})
    else setLocal(state=>changeAmbience(state,item))
  }
  function react(kind:OwlAction,second=false) {
    setAction({kind,second,start:performance.now()/1000})
    if(kind==='feed')nextOwl.current=pair && !second
  }
  useEffect(()=>{
    if(!action)return
    const timer=setTimeout(()=>setAction(undefined),reactionDuration(action.kind)*1000)
    return ()=>clearTimeout(timer)
  },[action])
  useLayoutEffect(()=>{
    // У приветствия свой отсчёт времени, даже если в этот момент меняется свет.
    if(transition.current.to!==scene)
      transition.current={from:transition.current.to,to:scene,start:performance.now()/1000}
    const {from,start}=transition.current
    return animateScene(canvas.current!,scene,(ctx,t,current,elapsed)=>{
      drawLivingRoom(ctx,t,current,elapsed===Infinity?Infinity:t-start,from,{lamp,weather,garland},action,winter)
    })
  },[scene,lamp,weather,garland,action,winter])
  return <section className="stage emptyRoom" aria-label="Комната">
    <div className="livingRoom" role="group" aria-label="Гостиная">
      <canvas ref={canvas} width="208" height="124" aria-hidden="true"/>
      <IconButton style={area(15,2,178,18)} label="Сменить цвет гирлянды" onClick={()=>change('garland')}/>
      <IconButton style={area(47,20,114,49)} label={{clear:'Включить дождь',rain:'Включить снег',snow:winter?'Оставить лёгкий снег':'Вернуть ясное небо'}[weather]}
        onClick={()=>change('window')}/>
      <IconButton style={area(35,44,30,39)} label={lamp?'Выключить торшер':'Включить торшер'} onClick={()=>change('lamp')}/>
      <IconButton style={area(76,owlTop,28,91-owlTop)} label="Погладить лавандовую совушку" onClick={()=>react('pet')}/>
      {pair && <IconButton style={area(104,owlTop,28,91-owlTop)} label="Погладить голубую совушку" onClick={()=>react('pet',true)}/>}
      <IconButton style={area(49,87,25,27)} label="Угостить попкорном" onClick={()=>react('feed',pair && nextOwl.current)}/>
      <IconButton style={area(133,76,45,38)} label="Открыть медиатеку" onClick={()=>{location.hash='/library'}}/>
    </div>
    <div className="homeVoice" ref={voicePanel}/>
    <div className="homeMedia">
      <a href="#/library"><Play size={16}/>Выбрать фильм</a>
      <button onClick={link}><Link2 size={17}/>Открыть ссылку</button>
    </div>
    {progress!==null && <small role="status">Загружаем · {progress}%</small>}
  </section>
}
