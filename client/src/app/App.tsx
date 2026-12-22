import { useEffect, useRef, useState } from 'react'
import { Settings, LogOut, X, ArrowLeft, Upload, Bookmark, Link2 } from 'lucide-react'
import { useRoom } from '../room/useRoom'
import { rutubeId, origin } from '../../../shared/sources.ts'
import { RutubePlayer } from '../player/RutubePlayer'
import { Player } from '../player/Player'
import { Dashboard } from '../library/Dashboard'
import { Home } from '../library/Home'
import { useUpload } from '../library/useUpload'
import { Dialog } from '../ui/Dialog'
import { RoomPanel } from '../room/RoomPanel'
import { Splitter } from '../room/Splitter'
import { roomLabel } from '../room/room.ts'
import './app.css'

function page() {
  return location.hash.match(/^#\/room\/([a-z0-9-]+)$/)?.[1] ?? ''
}

export function App() {
  const [channel,setChannel]=useState(page)
  const [settings,setSettings]=useState(location.hash==='#/settings')
  const [library,setLibrary]=useState(false)
  const [linking,setLinking]=useState(false)
  const [choice,setChoice]=useState<{id:string,resume:boolean,url?:string}|null>(null)
  const [revision,setRevision]=useState(0)
  const [previews, setPreviews] = useState(() => localStorage.getItem('previews') !== 'off')
  useEffect(() => {
    const navigate = () => { setChannel(page()); setLinking(false); setChoice(null); setSettings(location.hash==='#/settings'); setLibrary(false); setError(''); window.scrollTo(0,0) }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const [error, setError] = useState('')
  const {room, signal, socket, pending, send} = useRoom(channel, setError)
  const picker = useRef<HTMLInputElement>(null)
  const volume = useRef(1)

  const {upload: uploadVideo, progress} = useUpload(setError)
  function upload(file?: File) {
    if (!room) return
    const connection = socket.current
    uploadVideo(file, id => {
      setRevision(n => n + 1)
      if (id && connection === socket.current && !room.current && room.roomId) {
        send({type:'select',id,onlyIfEmpty:true})
        setLibrary(false)
      }
    })
  }

  const selected = room?.movies.find(movie => movie.id === room.current)
  useEffect(()=>{
    if ((!selected || library) && document.fullscreenElement?.matches('.roomLayout')) {
      void document.exitFullscreen().catch(()=>{})
    }
  },[selected,library])
  function select(id: string | null, resume = false) {
    if (id !== room?.current) send({type:'select',id,resume})
    setLibrary(false)
  }

  const addButton = <button className="upload" disabled={!room || progress !== null} onClick={() => picker.current?.click()}>
    <Upload size={17}/>{progress === null ? 'Загрузить файл' : 'Загружаем · ' + progress + '%'}
  </button>
  const active=room?.rooms?.find(r=>r.id===channel)
  const linkForm = <form className="linkForm" onSubmit={event => {
    event.preventDefault()
    const video = rutubeId(new FormData(event.currentTarget).get('url'))
    if (!video) return setError('Нужна публичная ссылка вида https://rutube.ru/video/…')
    setError('')
    const url=origin + '/video/' + video + '/'
    if (!active) {
      setLinking(false)
      setChoice({id:'rutube:'+video,url,resume:false})
      return
    }
    send({type:'open',url})
    setLibrary(false)
  }}>
    <Link2 size={19}/>
    <input required name="url" aria-label="Ссылка на RUTUBE" placeholder="Вставьте ссылку на видео RUTUBE" />
    <button className="primary">Открыть</button>
  </form>
  return <main className={!channel && !settings ? "landing" : undefined} onDragOver={e => e.preventDefault()} onDrop={e => {e.preventDefault(); upload(e.dataTransfer.files[0])}}>
    <input ref={picker} hidden type="file" accept=".mp4,.mkv" onChange={e => {
      upload(e.target.files?.[0])
      e.target.value = ''
    }}/>
    {(channel || settings) && <header>
      <a className="brand" href="#/" aria-label="sofaTV — Главная"><img src="/owl44.svg" alt=""/>sofaTV</a>
      {active && <span className="currentRoom">{active.name}</span>}
      <small role="status" title={location.host}><i className={room ? 'online' : ''}/>{room ? roomLabel(location.hostname) : 'Подключение…'}</small>
      {active ? <a href="#/" className="exitRoom"><LogOut size={17}/>Выйти</a>
        : <a href="#/settings" className="gear" title="Настройки" aria-label="Настройки"><Settings size={20}/></a>}
    </header>}
    {error && !linking && <p role="alert">{error}</p>}
    {settings ? <section className="settings">
      <a href="#/"><ArrowLeft size={18}/>Главная</a>
      <h1>Настройки</h1>
      <form className="linkForm" onSubmit={event=>{
        event.preventDefault()
        const name=String(new FormData(event.currentTarget).get('name') ?? '').trim()
        localStorage.setItem('viewerName',name)
        send({type:'name',name})
      }}>
        <input aria-label="Имя" name="name" placeholder="Имя" maxLength={24} defaultValue={localStorage.getItem('viewerName') ?? ''}/>
        <button className="primary">Сохранить</button>
      </form>
      <p>Сервер · {location.host}</p>
      <label><input type="checkbox" checked={previews} onChange={e => {
        setPreviews(e.target.checked)
        localStorage.setItem('previews', e.target.checked ? 'on' : 'off')
      }}/> Показывать кадры из фильмов в медиатеке</label>
    </section> : !room || (channel && !active) || room.roomId!== (channel || null) ? <p>Подключаемся…</p>
      : !active ? <>
        <Dashboard room={room} revision={revision} previews={previews} upload={addButton}
          create={name=>{setError('');send({type:'create',name})}}
          select={(id,resume=false)=>setChoice({id,resume})}
          link={()=>{setError('');setLinking(true)}}
          refresh={()=>{send({type:'refresh'});setRevision(n=>n+1)}}/>
        {linking && <Dialog title="Открыть ссылку RUTUBE" close={()=>{setLinking(false);setError('')}}>
          {linkForm}
          {error && <p role="alert">{error}</p>}
        </Dialog>}
        {choice && <Dialog title="Выберите комнату" close={()=>setChoice(null)}>
          <p>{room.movies.find(m=>m.id===choice.id)?.title ?? choice.url}</p>
          {room.rooms.map(r=><button key={r.id} className="pickRow" onClick={()=>{
            if (r.current && r.current!==choice.id && !window.confirm('Заменить фильм в комнате «'+r.name+'» для всех участников?')) return
            pending.current={...choice,room:r.id,expected:r.current ?? null}
            location.hash='/room/'+r.id
          }}>
            <span>{r.name}</span><small>{r.current===choice.id?'Уже открыт':r.current?'Заменить фильм':r.count?r.count+' онлайн':'Пусто'}</small>
          </button>)}
        </Dialog>}
      </>
      : <div className="roomLayout" key={active.id}>
        <RoomPanel room={room} send={send} signal={signal}/>
        <Splitter pane="sidebar"/>
        <section className="stage">
        {(!selected || library) && linkForm}
        {(!selected || library) ? <>
          {selected && <button onClick={()=>setLibrary(false)}><ArrowLeft size={17}/>К фильму</button>}
          <Home room={room} select={select} addButton={addButton} previews={previews}
            refresh={()=>send({type:'refresh'})}/>
        </> : <>
      <div className="bar">
        <button onClick={()=>setLibrary(true)}><ArrowLeft size={17}/>Медиатека</button>
        <h1>{selected.title}</h1>
        <button onClick={() => select(null)} title="Завершить просмотр для всех"><X size={18}/>Закрыть фильм</button>
      </div>
      {selected.rutube ? <>
        <RutubePlayer key={selected.id} videoId={selected.rutube} state={room.state}
          send={cmd => send({...cmd,id:selected.id})}>
          <button disabled={selected.saved} onClick={() => {
            setError('')
            send({type:'save',id:selected.id})
          }}><Bookmark size={18}/>{selected.saved ? 'В медиатеке' : 'Сохранить в медиатеку'}</button>
          <a target="_blank" rel="noopener" href={origin + '/video/' + selected.rutube + '/'}>Открыть на RUTUBE ↗</a>
        </RutubePlayer>
      </> : <Player key={selected.id} movie={selected} volumeRef={volume} state={room.state} preparing={room.preparing}
        send={cmd => send({...cmd,id:selected.id})}/>}
        </>}
        </section>
      </div>}
  </main>
}
