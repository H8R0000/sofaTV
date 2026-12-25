import { useEffect, useState, type RefObject } from 'react'
import { PictureInPicture2, PictureInPicture } from 'lucide-react'

export function MiniButton({video}:{video?:RefObject<HTMLVideoElement|null>}) {
  const [active,setActive]=useState(false)
  const [failed,setFailed]=useState(false)
  const desktop=document.documentElement.hasAttribute('data-sofa-viewer')
  useEffect(()=>{
    const el=video?.current
    if (!el || desktop) return
    const update=()=>setActive(document.pictureInPictureElement===el)
    el.addEventListener('enterpictureinpicture',update)
    el.addEventListener('leavepictureinpicture',update)
    return ()=>{
      el.removeEventListener('enterpictureinpicture',update)
      el.removeEventListener('leavepictureinpicture',update)
      if (document.pictureInPictureElement===el) void document.exitPictureInPicture().catch(()=>{})
    }
  },[desktop,video])
  if (!desktop && (!video || !document.pictureInPictureEnabled)) return null
  const label=active?'Вернуть в комнату':'Поверх окон'
  return <>
    {failed && <small role="alert">Мини-окно недоступно</small>}
    <button data-mini title={label} aria-label={label} onClick={async()=>{
      if (desktop || !video?.current) return
      setFailed(false)
      try {
        if (document.pictureInPictureElement===video.current) await document.exitPictureInPicture()
        else await video.current.requestPictureInPicture()
      } catch { setFailed(true) }
    }}>{active?<PictureInPicture/>:<PictureInPicture2/>}</button>
  </>
}
