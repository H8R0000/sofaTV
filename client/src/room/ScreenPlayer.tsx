import { useEffect, useRef, useState } from 'react'
import { Volume2 } from 'lucide-react'
import { FullscreenButton } from '../player/FullscreenButton'
import { MiniButton } from '../player/MiniButton'
import { toggleRoomFullscreen } from '../player/fullscreen.ts'

export function ScreenPlayer({name,stream,local,joined,stop}:{
  name:string,stream:MediaStream|null,local:boolean,joined:boolean,stop:()=>void
}) {
  const video=useRef<HTMLVideoElement>(null)
  const [blocked,setBlocked]=useState(false)
  useEffect(()=>{
    const el=video.current
    if (!el || !stream) return
    el.srcObject=stream
    setBlocked(false)
    void el.play().catch(()=>{if (el.srcObject===stream) setBlocked(true)})
    return ()=>{el.srcObject=null}
  },[stream])
  return <>
    <div className="bar"><h1>Показывает экран · {name}</h1></div>
    <div className="screen liveScreen">
      {stream ? <video ref={video} muted={local} playsInline
        onDoubleClick={event=>void toggleRoomFullscreen(event.currentTarget).catch(()=>{})}/> :
        <p>{joined?'Подключение…':'Для просмотра войдите в звонок'}</p>}
      <div className="controls">
        <div className="row">
          {blocked && stream && <button onClick={()=>void video.current?.play().then(()=>setBlocked(false)).catch(()=>{})}>Смотреть</button>}
          {local ? <>
            <button onClick={stop}>Завершить показ</button>
            {!stream?.getAudioTracks().length && <small>Без звука источника</small>}
          </> : stream && <>
            <Volume2 size={18}/>
            <input type="range" min="0" max="100" defaultValue="100" aria-label="Громкость трансляции"
              onChange={event=>{if(video.current) video.current.volume=Number(event.target.value)/100}}/>
          </>}
          {stream && <MiniButton video={video}/>}
          <FullscreenButton/>
        </div>
      </div>
    </div>
  </>
}
