import { useEffect, useRef, useState } from 'react'
import { Armchair, Settings, LogOut, X, ArrowLeft, Upload, Bookmark, Link2 } from 'lucide-react'
import type { Signal } from './Voice'
import { rutubeId, origin } from '../../shared/sources.ts'
import { RutubePlayer } from './RutubePlayer'
import { type Snapshot, isNewer, localPlayback } from '../../shared/playback.ts'
import { Player } from './Player'
import { Lobby } from './Lobby'
import { Home } from './Home'
import { RoomPanel } from './RoomPanel'
import { Splitter } from './Splitter'
import { roomLabel } from '../../shared/room.ts'
import './style.css'

function page() {
  return location.hash.match(/^#\/room\/([a-z0-9-]+)$/)?.[1] ?? ''
}

export function App() {
  const [channel,setChannel]=useState(page)
  const [settings,setSettings]=useState(location.hash==='#/settings')
  const [library,setLibrary]=useState(false)
  const [previews, setPreviews] = useState(() => localStorage.getItem('previews') !== 'off')
  useEffect(() => {
    const navigate = () => { setChannel(page()); setSettings(location.hash==='#/settings'); setLibrary(false); setError(''); window.scrollTo(0,0) }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const socket = useRef<WebSocket | null>(null)
  const [room, setRoom] = useState<Snapshot | null>(null)
  const [signal,setSignal]=useState<Signal|null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const volume = useRef(1)


  useEffect(() => {
    let timer: number
    function connect() {
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/room' + (channel?'?room='+channel:''))
      socket.current = ws
      ws.onopen = () => {
        const name = localStorage.getItem('viewerName')
        if (name) ws.send(JSON.stringify({type:'name',name}))
      }
      ws.onmessage = event => {
        const next: Snapshot | {error:string} | Signal = JSON.parse(event.data)
        if ('error' in next) return setError(next.error)
        if ('type' in next) return setSignal(next)
        if (next.created) {location.hash='/room/'+next.created;return}
        if (channel && !next.roomId) {location.hash='/';return}
        if (!next.voice?.includes(next.self) || next.voice.length<2) setSignal(null)
        next.state = localPlayback(next.state,next.serverNow,Date.now())
        setRoom(prev => prev && prev.roomId===next.roomId && !isNewer(prev.state, next.state)
          ? {...next, state: prev.state} : next)
      }
      ws.onclose = () => {
        setRoom(null)
        setSignal(null)
        timer = window.setTimeout(connect, 1500)
      }
    }
    connect()
    return () => {
      clearTimeout(timer)
      if (socket.current) {
        socket.current.onmessage = null
        socket.current.onclose = null
        socket.current.close()
      }
    }
  }, [channel])

  function upload(file?: File) {
    if (!file || progress !== null || !room) return
    if (!/\.mp4$/i.test(file.name) || !file.size || file.size > 16 * 1024 ** 3) {
      setError('Выберите непустой MP4 до 16 ГБ.')
      return
    }
    setError('')
    setProgress(0)
    const connection=socket.current
    const req = new XMLHttpRequest()
    req.open('PUT', '/video')
    req.setRequestHeader('Content-Type', 'video/mp4')
    req.setRequestHeader('X-File-Name', encodeURIComponent(file.name))
    req.upload.onprogress = e => setProgress(Math.floor(e.loaded / file.size * 100))
    req.onloadend = () => {
      setProgress(null)
      if (req.status===201 && connection===socket.current && !room.current && room.roomId) {
        send({type:'select',id:JSON.parse(req.responseText).id,onlyIfEmpty:true})
        setLibrary(false)
      }
      if (req.status === 409) setError('Другой файл ещё загружается. Попробуйте чуть позже.')
      else if (req.status !== 201) setError('Загрузка не удалась. Проверьте свободное место и повторите.')
    }
    req.send(file)
  }

  const selected = room?.movies.find(movie => movie.id === room.current)
  useEffect(()=>{
    if ((!selected || library) && document.fullscreenElement?.matches('.roomLayout')) {
      void document.exitFullscreen().catch(()=>{})
    }
  },[selected,library])
  function send(message: object) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message))
  }
  function select(id: string | null, resume = false) {
    if (id !== room?.current) send({type:'select',id,resume})
    setLibrary(false)
  }

  const addButton = <button className="upload" disabled={!room || progress !== null} onClick={() => picker.current?.click()}>
    <Upload size={17}/>{progress === null ? 'Добавить видео' : 'Загружаем · ' + progress + '%'}
  </button>
  const active=room?.rooms?.find(r=>r.id===channel)
  const linkForm = <form className="linkForm" onSubmit={event => {
    event.preventDefault()
    const video = rutubeId(new FormData(event.currentTarget).get('url'))
    if (!video) return setError('Нужна публичная ссылка вида https://rutube.ru/video/…')
    setError('')
    send({type:'open',url:origin + '/video/' + video + '/'})
    setLibrary(false)
  }}>
    <Link2 size={19}/>
    <input required name="url" aria-label="Ссылка на RUTUBE" placeholder="Вставьте ссылку на видео RUTUBE" />
    <button className="primary">Открыть</button>
  </form>
  return <main onDragOver={e => e.preventDefault()} onDrop={e => {e.preventDefault(); upload(e.dataTransfer.files[0])}}>
    <input ref={picker} hidden type="file" accept=".mp4" onChange={e => {
      upload(e.target.files?.[0])
      e.target.value = ''
    }}/>
    <header>
      <a className="brand" href="#/" aria-label="sofaTV — Главная"><Armchair size={32}/>sofa<span>TV</span></a>
      {active && <span className="currentRoom">{active.name}</span>}
      <small role="status" title={location.host}><i className={room ? 'online' : ''}/>{room ? roomLabel(location.hostname) : 'Подключение…'}</small>
      {active ? <a href="#/" className="exitRoom"><LogOut size={17}/>Выйти</a>
        : <a href="#/settings" className="gear" title="Настройки" aria-label="Настройки"><Settings size={20}/></a>}
    </header>
    {error && <p role="alert">{error}</p>}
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
      : !active ? <Lobby rooms={room.rooms} create={name=>{setError('');send({type:'create',name})}}/>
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
          send={cmd => send({...cmd,id:selected.id})}/>
        <div className="actions">
          <button disabled={selected.saved} onClick={() => {
            setError('')
            send({type:'save',id:selected.id})
          }}><Bookmark size={18}/>{selected.saved ? 'В медиатеке' : 'Сохранить в медиатеку'}</button>
          <a target="_blank" rel="noopener" href={origin + '/video/' + selected.rutube + '/'}>Открыть на RUTUBE ↗</a>
        </div>
      </> : <Player key={selected.id} movie={selected} volumeRef={volume} state={room.state} preparing={room.preparing}
        send={cmd => send({...cmd,id:selected.id})}/>}
        </>}
        </section>
      </div>}
  </main>
}
