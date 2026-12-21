import { useEffect, useRef, useState } from 'react'
import { Armchair, Users, MonitorPlay, Settings, CopyPlus, X, ArrowLeft, Upload, Bookmark, Link2 } from 'lucide-react'
import { rutubeId, origin } from '../../shared/sources.ts'
import { RutubePlayer } from './RutubePlayer'
import { type Snapshot, isNewer, localPlayback } from '../../shared/playback.ts'
import { Player } from './Player'
import { Home } from './Home'
import './style.css'

function page() {
  return location.hash === '#/room' ? 'room' : location.hash === '#/settings' ? 'settings' : 'home'
}

export function App() {
  const [route, setRoute] = useState(page)
  const [previews, setPreviews] = useState(() => localStorage.getItem('previews') !== 'off')
  useEffect(() => {
    const navigate = () => { setRoute(page()); window.scrollTo(0,0) }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const socket = useRef<WebSocket | null>(null)
  const [room, setRoom] = useState<Snapshot | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const volume = useRef(1)


  useEffect(() => {
    let timer: number
    function connect() {
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/room')
      socket.current = ws
      ws.onopen = () => {
        const name = localStorage.getItem('viewerName')
        if (name) ws.send(JSON.stringify({type:'name',name}))
      }
      ws.onmessage = event => {
        const next: Snapshot | {error:string} = JSON.parse(event.data)
        if ('error' in next) return setError(next.error)
        next.state = localPlayback(next.state,next.serverNow,Date.now())
        setRoom(prev => prev && !isNewer(prev.state, next.state)
          ? {...next, state: prev.state} : next)
      }
      ws.onclose = () => {
        setRoom(null)
        timer = window.setTimeout(connect, 1500)
      }
    }
    connect()
    return () => {
      clearTimeout(timer)
      if (socket.current) {
        socket.current.onclose = null
        socket.current.close()
      }
    }
  }, [])

  function upload(file?: File) {
    if (!file || progress !== null || !room) return
    if (!/\.mp4$/i.test(file.name) || !file.size || file.size > 16 * 1024 ** 3) {
      setError('Выберите непустой MP4 до 16 ГБ.')
      return
    }
    setError('')
    setProgress(0)
    const req = new XMLHttpRequest()
    req.open('PUT', '/video')
    req.setRequestHeader('Content-Type', 'video/mp4')
    req.setRequestHeader('X-File-Name', encodeURIComponent(file.name))
    req.upload.onprogress = e => setProgress(Math.floor(e.loaded / file.size * 100))
    req.onloadend = () => {
      setProgress(null)
      if (req.status === 201 && !room.current) location.hash = '/room'
      if (req.status === 409) setError('Другой файл ещё загружается. Попробуйте чуть позже.')
      else if (req.status !== 201) setError('Загрузка не удалась. Проверьте свободное место и повторите.')
    }
    req.send(file)
  }

  const selected = room?.movies.find(movie => movie.id === room.current)
  function send(message: object) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message))
  }
  function select(id: string | null, resume = false) {
    if (id !== room?.current) send({type:'select',id,resume})
    location.hash = id ? '/room' : '/'
  }

  const addButton = <button className="upload" disabled={!room || progress !== null} onClick={() => picker.current?.click()}>
    <Upload size={17}/>{progress === null ? 'Добавить видео' : 'Загружаем · ' + progress + '%'}
  </button>
  const inRoom = route === 'room'
  const linkForm = <form className="linkForm" onSubmit={event => {
    event.preventDefault()
    const video = rutubeId(new FormData(event.currentTarget).get('url'))
    if (!video) return setError('Нужна публичная ссылка вида https://rutube.ru/video/…')
    setError('')
    send({type:'open',url:origin + '/video/' + video + '/'})
    location.hash = '/room'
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
      <nav>
        <a href="#/" aria-current={!inRoom && route !== 'settings' ? 'page' : undefined}>Главная</a>
        <a href="#/room" aria-current={inRoom ? 'page' : undefined}><MonitorPlay size={17}/>Кинозал</a>
      </nav>
      <small role="status"><i className={room ? 'online' : ''}/>{room ? 'Онлайн' : 'Подключение…'}</small>
      <div className="people" title={room?.names.join(', ')}><Users size={17}/>{room?.viewers ?? 0}
        <span>{room?.names.join(' · ')}</span>
      </div>
      <a href="#/room" target="_blank" rel="noopener" className="second" aria-label="Второе окно" title="Второе окно"><CopyPlus size={17}/><span>Второе окно</span></a>
      <a href="#/settings" className="gear" title="Настройки" aria-label="Настройки"><Settings size={20}/></a>
    </header>
    {error && <p role="alert">{error}</p>}
    {room && route !== 'settings' && (!inRoom || !selected) && linkForm}
    {route === 'settings' ? <section className="settings">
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
      <p>Онлайн · {room?.names.join(', ')}</p>
      <p>Сервер · {location.host}</p>
      <label><input type="checkbox" checked={previews} onChange={e => {
        setPreviews(e.target.checked)
        localStorage.setItem('previews', e.target.checked ? 'on' : 'off')
      }}/> Показывать кадры из фильмов в медиатеке</label>
      {selected && <a className="primary" href="#/room">Вернуться в кинозал</a>}
    </section> : inRoom && room && !selected ? <section className="hero">
      <div className="copy">
        <div className="eyebrow"><MonitorPlay size={18}/>Кинозал</div>
        <h1>Ждём фильм</h1>
        <a className="primary" href="#/">Открыть медиатеку</a>
      </div>
    </section> : inRoom && room && selected ? <>
      <div className="bar">
        <a href="#/" aria-label="В медиатеку"><ArrowLeft size={22}/></a>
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
      </> : <Player key={selected.id} movie={selected} volumeRef={volume} state={room.state}
        send={cmd => send({...cmd,id:selected.id})}/>}
    </> : room ? <Home room={room} select={select} addButton={addButton} previews={previews}
      refresh={() => send({type:'refresh'})}/> : <p>Подключаемся к серверу…</p>}
  </main>
}
