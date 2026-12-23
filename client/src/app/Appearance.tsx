import { useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { avatars, isAvatar } from '../../../shared/avatars.ts'
import { themes, themeFor } from './theme.ts'

export function savedAvatar() {
  const raw=localStorage.getItem('viewerAvatar')
  if (raw && isAvatar(Number(raw))) return Number(raw)
  const id=Math.floor(Math.random()*avatars.length)
  localStorage.setItem('viewerAvatar',String(id))
  return id
}

export function Avatar({id,name,children}:{id?:number|null,name:string,children?:ReactNode}) {
  const position=isAvatar(id) ? `${id%4*100/3}% ${id<4?0:100}%` : undefined
  return <span aria-hidden="true" className={position?'avatar pet':'avatar'} style={{backgroundPosition:position}}>
    {!position && name.slice(0,1).toUpperCase()}{children}
  </span>
}

export function Appearance({send}:{send:(message:object)=>void}) {
  const [theme,setTheme]=useState(()=>themeFor(localStorage.getItem('theme')))
  const [avatar,setAvatar]=useState(savedAvatar)
  return <>
    <h2>Аватар</h2>
    <div className="petChoices">
      {avatars.map((name,id)=><button key={id} title={name} aria-label={name} aria-pressed={id===avatar}
        onClick={()=>{
          localStorage.setItem('viewerAvatar',String(id))
          setAvatar(id)
          send({type:'name',name:localStorage.getItem('viewerName') ?? '',avatar:id})
        }}>
        <Avatar id={id} name={name}/>
        {id===avatar && <Check size={16}/>}
      </button>)}
    </div>
    <h2>Тема</h2>
    <div className="themeChoices">
      {Object.entries(themes).map(([key,title])=><button key={key} aria-pressed={theme===key} onClick={()=>{
        document.documentElement.dataset.theme=key
        localStorage.setItem('theme',key)
        setTheme(key)
      }}>
        <span data-theme={key}/>{title}
      </button>)}
    </div>
  </>
}
