import { useCallback, useEffect, useState } from 'react'
import { ChevronDown, LayoutGrid, List, Film, Play, RotateCcw, Search, TvMinimalPlay, Layers } from 'lucide-react'
import { catalog, featuredMovie, type Card } from './catalog.ts'
import { queueSummary, timeLeft } from './imports.ts'
import { compareImports } from '../../../shared/imports.ts'
import { ArrowUpToLine } from 'lucide-react'
import { Frame } from './Frame'
import { Dialog } from '../ui/Dialog'
import { Remove, Removal, type Selection } from './Removal'
import { positionAt, type Movie, type Snapshot } from '../../../shared/playback.ts'

type Props = {
  room: Snapshot
  select: (id: string, resume?: boolean) => void
  historyOnly?: boolean
  refresh: () => void
  prioritize: (id:string)=>void
}

function stamp(seconds: number) {
  const s = Math.floor(seconds)
  return [Math.floor(s/3600), Math.floor(s/60)%60, s%60].slice(s < 3600 ? 1 : 0)
    .map(n => String(n).padStart(2,'0')).join(':')
}

function Episodes({card,select,close,choose}:{card:Card,select:Props['select'],close:()=>void,choose:(selection:Selection)=>void}) {
  const seasons=[...new Set(card.episodes.map(e=>e.season))]
  const [chosen,setSeason]=useState(card.episodes.find(e=>e.movie===card.movie)?.season ?? seasons[0])
  const season=seasons.includes(chosen)?chosen:seasons[0]
  const episodes=card.episodes.filter(e=>e.season===season)
  return <Dialog title={card.title} close={close}>
    <div className="seasons">{seasons.map(n=><button key={n} aria-pressed={n===season} onClick={()=>setSeason(n)}>Сезон {n}</button>)}
      <Remove label={'сезон '+season+' · '+card.title} movies={episodes.map(e=>e.movie)} choose={choose}/>
    </div>
    {episodes.map(({number,movie})=>
      <div className="episodeRow" key={movie.id}>
      <button className="pickRow" title={movie.title} disabled={movie.pending}
        onClick={()=>select(movie.id,!!movie.progress)}>
        <span>Серия {number}</span>
        <small>{movie.pending?(movie.problem || movie.stage || 'В очереди'):movie.progress?'С '+stamp(movie.progress.position):movie.stream?'HLS':'MP4'}</small>
        {!movie.pending && <Play size={16}/>}
      </button>
      <Remove label={movie.title} movies={[movie]} choose={choose}/>
      </div>)}
  </Dialog>
}

export function Home({room, select, refresh, prioritize, historyOnly}: Props) {
  const [list,setList]=useState(false)
  const [series,setSeries]=useState('')
  const [removal,setRemoval]=useState<Selection>()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('recent')
  const [durations, setDurations] = useState<Record<string, number>>({})
  const rememberDuration=useCallback((id:string,seconds:number)=>{
    setDurations(old=>old[id]===seconds ? old : {...old,[id]:seconds})
  },[])
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!room.state.playing) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [room.state.playing])

  const recent = [...room.movies].sort((a,b) => (b.progress?.watchedAt ?? 0) - (a.progress?.watchedAt ?? 0))
  const active = room.movies.find(m => m.id === room.current)
  const library = recent.filter(m => !m.rutube || m.saved)
  const hero = room.presenter ? undefined : featuredMovie(recent,active)
  const history = recent.filter(m => m.progress && m.id !== active?.id)
  const cards=catalog(library)
  const jobs=library.filter(m=>m.pending).sort(compareImports)
  const nextJob=jobs.find(m=>!m.stage && !m.problem)
  const queue=queueSummary(jobs)
  const opened=cards.find(c=>c.title===series && c.episodes.length)
  const term=query.toLowerCase().trim()
  const matches=cards.filter(c=>c.title.toLowerCase().includes(term) || c.episodes.some(e=>e.movie.title.toLowerCase().includes(term)))
  if (sort === 'name') matches.sort((a,b) => a.title.localeCompare(b.title,'ru',{numeric:true}))
  const position = (movie:Movie) => movie.id === room.current
    ? positionAt(room.state, now) : movie.progress?.position ?? 0
  function frame(movie:Movie) {
    if (movie.pending) return null
    if (movie.rutube) return movie.poster && <img key={movie.poster} className="frame" src={movie.poster}
      alt="" loading="lazy" referrerPolicy="no-referrer" onLoad={e=>e.currentTarget.classList.add('ready')}/>
    return <Frame key={[movie.id,movie.bytes,movie.modified].join('-')} id={movie.id}
      offset={position(movie)} onDuration={rememberDuration}/>
  }
  function timeline(movie:Movie) {
    const duration = durations[movie.id]
    return duration && position(movie) > 0 ? <progress max={duration} value={position(movie)}/> : null
  }
  const elapsed = hero ? position(hero) : 0
  const finished = hero && durations[hero.id] && elapsed >= durations[hero.id] - 0.5
  const resume = elapsed > 0 && !finished
  const featured=cards.find(c=>c.episodes.some(e=>e.movie===hero))
  const episode=featured?.episodes.find(e=>e.movie===hero)
  if (historyOnly) return <section className="history">
    {!history.length && <p>История пока пуста</p>}
    {history.map(movie => <button key={movie.id} onClick={() => select(movie.id,true)}>
      <Film size={18}/><span className="title">{movie.title}</span>
      <small>{new Date(movie.progress!.watchedAt).toLocaleDateString('ru-RU')}</small>
      {stamp(position(movie))}<Play size={16}/>
    </button>)}
  </section>
  return <>
    {opened && <Episodes card={opened} choose={setRemoval} close={()=>setSeries('')} select={(id,resume)=>{setSeries('');select(id,resume)}}/>}
    {removal && <Removal selection={removal} close={()=>setRemoval(undefined)} done={()=>{setRemoval(undefined);setSeries('')}}/>}
    {room.presenter && <section className="liveBanner">
      <div><div className="eyebrow"><TvMinimalPlay size={17}/>Демонстрация экрана</div>
        <h2>{room.names[room.members.indexOf(room.presenter)]} показывает экран</h2></div>
      <a className="primary" href="#/room/main">В комнату</a>
    </section>}
    {hero && <section className="hero">
      <div className="thumb">{frame(hero)}</div>
      <div className="copy">
        <div className="eyebrow"><TvMinimalPlay size={17}/>
          {active ? 'В комнате' : resume ? 'Недавно смотрели' : 'В медиатеке'}
        </div>
        <h1 title={featured?.title ?? hero.title}>{featured?.title ?? hero.title}</h1>
        {episode && <p>Сезон {episode.season} · Серия {episode.number}</p>}
        <div className="runtime">{timeline(hero)}{stamp(elapsed)}
          {hero.rutube ? ' · RUTUBE' : durations[hero.id] ? ' / ' + stamp(durations[hero.id]) : ' · MP4'}
          {active && (room.state.playing ? ' · Идёт просмотр' : ' · На паузе')}
        </div>
        <div className="actions">
          <button className="primary" onClick={() => select(hero.id, resume)}>
            <Play size={18} fill="currentColor"/>{active ? 'В комнату' : resume ? 'Продолжить' : 'Смотреть'}
          </button>
          {!active && resume && <button onClick={() => select(hero.id)}><RotateCcw size={17}/>С начала</button>}
          {featured && <button aria-label="Серии" onClick={()=>setSeries(featured.title)}><List size={18}/></button>}
        </div>
    </div>
    </section>}
    <section className="library">
      <div className="tools">
        <h2>В коллекции <span>{cards.length}</span></h2>
        {!!cards.length && <>
          <label className="search"><Search size={16}/><input type="search" aria-label="Поиск по названию"
            placeholder="Фильм или сериал" value={query} onChange={e => setQuery(e.target.value)}/></label>
          <label className="collectionSort">
            <select aria-label="Сортировка" value={sort} onChange={e => setSort(e.target.value)}>
              <option value="recent">Недавние</option><option value="name">По названию</option>
            </select>
            <ChevronDown size={16} aria-hidden="true"/>
          </label>
          <button title="Сеткой" aria-label="Сеткой" aria-pressed={!list} onClick={()=>setList(false)}><LayoutGrid size={18}/></button>
          <button title="Списком" aria-label="Списком" aria-pressed={list} onClick={()=>setList(true)}><List size={18}/></button>
        </>}
      </div>
      {!!jobs.length && <div className="jobs" role="group" aria-label="Обработка MKV">
        {queue && queue.total>1 && <div className="queueTotal">
          <strong>Готово {queue.completed} из {queue.total}</strong>
          <progress aria-label="Вся очередь" max={100} value={queue.percent}/>
          <small>{queue.remaining!==undefined && timeLeft(queue.remaining)}<b>{queue.percent}%</b></small>
        </div>}
        {jobs.map(m=><div key={m.id} className={m.problem?'jobError':m.stage?'jobActive':'jobWaiting'}>
          <span className="title" title={m.title}>{m.title}</span>
          <small>
            {m.problem || m.stage || (m===nextJob && queue?'Далее':'В очереди')}
            {m.conversion?.remaining!==undefined && <span>{timeLeft(m.conversion.remaining)}</span>}
            {m.conversion && <b>{m.conversion.percent}%</b>}
          </small>
          {!m.problem && <progress aria-label={m.title} max={100} value={m.conversion?.percent ?? 0}/>}
          {queue && !m.stage && !m.problem && m!==nextJob &&
            <button title="Обработать первой" aria-label={'Обработать первой · '+m.title}
              onClick={()=>prioritize(m.id)}><ArrowUpToLine size={16}/></button>}
          {m.problem && <button onClick={refresh}>Повторить</button>}
          {m.problem && <Remove label={m.title+'.mkv'} movies={[m]} choose={setRemoval}/>}
        </div>)}
      </div>}
      {!library.length ? <p className="emptyLibrary">В медиатеке пока нет видео</p> : !matches.length ? <p>Ничего не найдено</p> :
        <div className={list?"movies rows":"movies"}>
          {matches.map(({movie,title,episodes}) => <div key={movie.id} className="movieCard">
            <button className="movie" disabled={movie.pending && !episodes.length}
            onClick={() => episodes.length ? setSeries(title) : select(movie.id)}>
            <span className="thumb">
              {frame(movie)}
              {!room.presenter && movie.id === room.current && <span className="live">В комнате</span>}
              <span className="length">{episodes.length ? <><Layers size={13}/> Сезонов: {new Set(episodes.map(e=>e.season)).size} · Серий: {episodes.length}</> :
                movie.pending ? movie.problem || movie.stage || 'В очереди' : movie.rutube ? 'RUTUBE' : durations[movie.id] ? stamp(durations[movie.id]) : 'MP4'}</span>
              <Play className="hoverPlay" fill="white"/>
              {timeline(movie)}
            </span>
            <span className="title" title={title}>{title}</span>
            </button>
            <Remove label={episodes.length?'весь сериал «'+title+'»':title}
              movies={episodes.length?episodes.map(e=>e.movie):[movie]} choose={setRemoval}/>
          </div>)}
        </div>}
    </section>
  </>
}
