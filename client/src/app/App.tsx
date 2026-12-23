import { useEffect, useRef, useState } from 'react'
import { X, Upload, Bookmark, Link2 } from 'lucide-react'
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
import { Navigation } from './Navigation'
import { Appearance } from './Appearance'
import './app.css'

function page() {
  const hash=location.hash.slice(2)
  if (hash.startsWith('room/')) return 'room'
  return ['settings','downloads','history'].includes(hash) ? hash : 'library'
}

export function App() {
  const [tab,setTab]=useState(page)
  const watching=tab==='room'
  const [people,setPeople]=useState<HTMLDivElement|null>(null)
  const [linking,setLinking]=useState(false)
  const [revision,setRevision]=useState(0)
  const [previews, setPreviews] = useState(() => localStorage.getItem('previews') !== 'off')
  useEffect(() => {
    const navigate = () => { setTab(page()); setLinking(false); setError(''); window.scrollTo(0,0) }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const [error, setError] = useState('')
  const {room, signal, socket, send} = useRoom(setError)
  useEffect(()=>{
    if (room) send({type:'viewing',enabled:watching})
  },[watching,room?.self])
  const picker = useRef<HTMLInputElement>(null)
  const volume = useRef(1)

  const {upload: uploadVideo, progress} = useUpload(setError)
  function upload(file?: File) {
    if (!room) return
    const connection = socket.current
    uploadVideo(file, id => {
      setRevision(n => n + 1)
      if (watching && page()==='room' && id && connection === socket.current && !room.current && room.roomId) {
        send({type:'select',id,onlyIfEmpty:true})
      }
    })
  }

  const selected = room?.movies.find(movie => movie.id === room.current)
  useEffect(()=>{
    if ((!selected || !watching) && document.fullscreenElement?.matches('.roomLayout')) {
      void document.exitFullscreen().catch(()=>{})
    }
  },[selected,watching])
  function select(id:string|null,resume=false,url?:string) {
    if (!room) return
    if (id!==room.current) {
      if (id && room.current && !window.confirm('Заменить фильм для всех?')) return
      send({type:url?'open':'select',id,resume,url,expected:room.current})
    }
    setLinking(false)
    location.hash='/room/main'
  }

  const addButton = <button className="upload" disabled={!room || progress !== null} onClick={() => picker.current?.click()}>
    <Upload size={17}/>{progress === null ? 'Загрузить файл' : 'Загружаем · ' + progress + '%'}
  </button>
  const linkForm = <form className="linkForm" onSubmit={event => {
    event.preventDefault()
    const video = rutubeId(new FormData(event.currentTarget).get('url'))
    if (!video) return setError('Нужна публичная ссылка вида https://rutube.ru/video/…')
    setError('')
    const url=origin + '/video/' + video + '/'
    select('rutube:'+video,false,url)
  }}>
    <Link2 size={19}/>
    <input required name="url" aria-label="Ссылка на RUTUBE" placeholder="Вставьте ссылку на видео RUTUBE" />
    <button className="primary">Открыть</button>
  </form>
  if (!room) return <main><p>{error || 'Подключаемся…'}</p></main>
  return <main className="landing dashboard" onDragOver={e => e.preventDefault()} onDrop={e => {e.preventDefault(); upload(e.dataTransfer.files[0])}}>
    <input ref={picker} hidden type="file" accept=".mp4,.mkv" onChange={e => {
      upload(e.target.files?.[0])
      e.target.value = ''
    }}/>
    <Navigation room={room} tab={tab} people={people} send={send} signal={signal}/>
    <div className="workspace">
    {error && !linking && <p role="alert">{error}</p>}
    {tab==='settings' ? <section className="settings">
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
      <Appearance send={send}/>
      <p>Сервер · {location.host}</p>
      <label><input type="checkbox" checked={previews} onChange={e => {
        setPreviews(e.target.checked)
        localStorage.setItem('previews', e.target.checked ? 'on' : 'off')
      }}/> Показывать кадры из фильмов в медиатеке</label>
    </section> : !watching ? <>
        <Dashboard room={room} tab={tab} revision={revision} previews={previews} upload={addButton}
          select={select}
          link={()=>{setError('');setLinking(true)}}
          refresh={()=>{send({type:'refresh'});setRevision(n=>n+1)}}/>
        {linking && <Dialog title="Открыть ссылку RUTUBE" close={()=>{setLinking(false);setError('')}}>
          {linkForm}
          {error && <p role="alert">{error}</p>}
        </Dialog>}
      </>
      : <div className="roomLayout">
        <RoomPanel room={room} send={send} people={setPeople}/>
        <Splitter pane="sidebar"/>
        <section className="stage">
        {!selected && linkForm}
        {!selected ? <>
          <Home room={room} select={select} addButton={addButton} previews={previews}
            refresh={()=>send({type:'refresh'})}/>
        </> : <>
      <div className="bar">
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
    </div>
  </main>
}
