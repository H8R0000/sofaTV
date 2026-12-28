import { useEffect, useRef, useState } from 'react'
import { Upload, Bookmark, Link2 } from 'lucide-react'
import { useRoom } from '../room/useRoom'
import { rutubeId, origin } from '../../../shared/sources.ts'
import { RutubePlayer } from '../player/RutubePlayer'
import { Player } from '../player/Player'
import { MovieStage } from '../player/MovieStage'
import { EmptyRoom } from '../room/EmptyRoom'
import { Dashboard } from '../library/Dashboard'
import { catalogTab, pageFor } from '../room/room.ts'
import { useUpload } from '../library/useUpload'
import { Dialog } from '../ui/Dialog'
import { RoomPanel } from '../room/RoomPanel'
import type { VoiceActions } from '../room/Voice'
import { Splitter } from '../room/Splitter'
import { Navigation } from './Navigation'
import { PresencePanel } from './PresencePanel'
import { Appearance } from './Appearance'
import './app.css'

function page() {
  return pageFor(location.hash)
}

export function App() {
  const [tab,setTab]=useState(page)
  const watching=tab==='room'
  const [people,setPeople]=useState<HTMLDivElement|null>(null)
  const [stage,setStage]=useState<HTMLElement|null>(null)
  const [linking,setLinking]=useState(false)
  const [revision,setRevision]=useState(0)
  useEffect(() => {
    const navigate = () => {
      setTab(page())
      setLinking(false)
      setError('')
      window.scrollTo(0,0)
      workspace.current?.scrollTo(0,0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const [error, setError] = useState('')
  const voice=useRef<VoiceActions>(null)
  const {room, profiles, rename, signal, socket, send} = useRoom(setError,tab==='library',reason=>voice.current?.denied(reason))
  const profileActions={
    dial:(target:string)=>voice.current?.dial(target),
    originalName:(id:string)=>profiles?.find(person=>person.id===id)?.name,
    rename
  }
  useEffect(()=>{
    if (room) send({type:'viewing',enabled:watching})
  },[watching,room?.self])
  const workspace=useRef<HTMLDivElement>(null)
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
    if (((!selected && !room?.presenter) || !watching) && document.fullscreenElement?.matches('.roomLayout')) {
      void document.exitFullscreen().catch(()=>{})
    }
  },[selected,watching,room?.presenter])
  function select(id:string|null,resume=false,url?:string) {
    if (!room) return
    if (id!==room.current) {
      if (room.presenter) return setError('Сначала завершите показ экрана')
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
  const me=room.members.indexOf(room.self)
  const section=catalogTab(tab)
  const openLink=()=>{setError('');setLinking(true)}
  const catalog=section && <Dashboard room={room} tab={section} revision={revision} upload={addButton}
    prioritize={id=>send({type:'prioritize',id})}
    select={select} progress={progress}
    link={openLink}
    refresh={()=>{send({type:'refresh'});setRevision(n=>n+1)}}/>
  return <main className="landing dashboard" onDragOver={e => e.preventDefault()} onDrop={e => {e.preventDefault(); upload(e.dataTransfer.files[0])}}>
    <input ref={picker} hidden type="file" accept=".mp4,.mkv" onChange={e => {
      upload(e.target.files?.[0])
      e.target.value = ''
    }}/>
    <Navigation voice={voice} room={room} tab={tab} people={people} stage={stage} send={send} signal={signal}/>
    <div className="workspace" ref={workspace}>
    {error && !linking && <p role="alert">{error}</p>}
    {tab==='settings' ? <Appearance send={send} currentName={room.names[me]} currentAvatar={room.avatars?.[me]}
      remote={room.remoteProfile ?? (!!room.profileId && room.profileId!==room.self)}/>
      : !watching ? catalog
      : <div className="roomLayout">
        <RoomPanel room={room} send={send} people={setPeople} actions={profileActions}/>
        <Splitter pane="sidebar"/>
        {room.presenter ? <section key="live" className="stage" ref={setStage}/>
        : !selected ? <EmptyRoom room={room} send={send} link={openLink} progress={progress} voicePanel={setStage}/>
        : <MovieStage key={selected.id} close={()=>select(null)}>
        {selected.rutube ?
        <RutubePlayer videoId={selected.rutube} state={room.state}
          send={cmd => send({...cmd,id:selected.id})}>
          <button disabled={selected.saved} onClick={() => {
            setError('')
            send({type:'save',id:selected.id})
          }}><Bookmark size={18}/>{selected.saved ? 'В медиатеке' : 'Сохранить в медиатеку'}</button>
          <a target="_blank" rel="noopener" href={origin + '/video/' + selected.rutube + '/'}>Открыть на RUTUBE ↗</a>
        </RutubePlayer>
        : <Player movie={selected} volumeRef={volume} state={room.state} preparing={room.preparing}
          send={cmd => send({...cmd,id:selected.id})}/>}
        </MovieStage>}
      </div>}
    {linking && <Dialog title="Открыть ссылку RUTUBE" close={()=>{setLinking(false);setError('')}}>
      {linkForm}
      {error && <p role="alert">{error}</p>}
    </Dialog>}
    </div>
    {!watching && room.presence && <PresencePanel room={room} actions={profileActions}/>}
  </main>
}
