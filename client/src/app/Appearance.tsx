import { useState, type ReactNode } from 'react'
import { Check, Server } from 'lucide-react'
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

export function Appearance({send,currentName,currentAvatar,remote}:{
  send:(message:object)=>void,currentName:string,currentAvatar?:number|null,remote:boolean
}) {
  const [theme,setTheme]=useState(()=>themeFor(localStorage.getItem('theme')))
  const avatar=currentAvatar ?? savedAvatar()
  const [draft,setDraft]=useState<string|null>(null)
  const name=(draft ?? currentName).trim()
  return <section className="settings">
    <h1>Профиль</h1>
    <div className="identity">
      <Avatar id={avatar} name={currentName}/>
      <strong>{name || currentName}</strong>
    </div>
    <form className="editName" onSubmit={event=>{
      event.preventDefault()
      if (name===currentName) return
      if (!remote) localStorage.setItem('viewerName',name)
      setDraft(null)
      send({type:'name',name,avatar,edit:'name'})
    }}>
      <label htmlFor="viewerName">Имя в комнате</label>
      <input id="viewerName" name="name" placeholder="Имя" maxLength={24}
        value={draft ?? currentName} onChange={event=>setDraft(event.target.value)}/>
      <button className="primary" disabled={name===currentName}>Сохранить</button>
    </form>
    <h2>Аватар</h2>
    <div className="petChoices">
      {avatars.map((name,id)=><button key={id} title={name} aria-label={name} aria-pressed={id===avatar}
        onClick={()=>{
          if (!remote) localStorage.setItem('viewerAvatar',String(id))
          send({type:'name',name:currentName,avatar:id,edit:'avatar'})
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
        <span className="themeSample" data-theme={key} aria-hidden="true"/>
        <span className="themeName">{title}{theme===key && <Check size={15}/>}</span>
      </button>)}
    </div>
    <small className="profileServer"><Server size={15}/>{location.host}</small>
  </section>
}
