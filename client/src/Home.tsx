import { useEffect, useState, type ReactNode } from 'react'
import { Clock3, Film, Play, RefreshCw, RotateCcw, Search, TvMinimalPlay } from 'lucide-react'
import { positionAt, type Movie, type Snapshot } from '../../shared/playback.ts'

type Props = {
  room: Snapshot
  previews: boolean
  select: (id: string, resume?: boolean) => void
  addButton: ReactNode
  refresh: () => void
}

function stamp(seconds: number) {
  const s = Math.floor(seconds)
  return [Math.floor(s/3600), Math.floor(s/60)%60, s%60].slice(s < 3600 ? 1 : 0)
    .map(n => String(n).padStart(2,'0')).join(':')
}

function Frame({movie, offset, onDuration}: {
  movie: Movie, offset: number, onDuration: (duration:number) => void
}) {
  const [visible, setVisible] = useState(false)
  return <video className={visible ? 'frame ready' : 'frame'} aria-hidden="true"
    muted playsInline preload="metadata" src={'/video/' + movie.id}
    onLoadedMetadata={event => {
      const el = event.currentTarget
      if (!Number.isFinite(el.duration)) return
      onDuration(el.duration)
      el.currentTime = offset > 0 && offset < el.duration ? offset : Math.min(20, el.duration * 0.15)
    }}
    onSeeked={() => setVisible(true)} onError={() => setVisible(false)}/>
}

export function Home({room, select, previews, addButton, refresh}: Props) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('recent')
  const [durations, setDurations] = useState<Record<string, number>>({})
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!room.state.playing) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [room.state.playing])

  const recent = [...room.movies].sort((a,b) => (b.progress?.watchedAt ?? 0) - (a.progress?.watchedAt ?? 0))
  const active = room.movies.find(m => m.id === room.current)
  const library = recent.filter(m => !m.rutube || m.saved)
  const hero = active ?? library[0]
  const history = recent.filter(m => m.progress && m.id !== active?.id).slice(0,5)
  const matches = library.filter(m => m.title.toLowerCase().includes(query.toLowerCase().trim()))
  if (sort === 'name') matches.sort((a,b) => a.title.localeCompare(b.title,'ru',{numeric:true}))
  const position = (movie:Movie) => movie.id === room.current
    ? positionAt(room.state, now) : movie.progress?.position ?? 0
  function frame(movie:Movie) {
    if (!previews) return null
    if (movie.rutube) return movie.poster && <img key={movie.poster} className="frame" src={movie.poster}
      alt="" loading="lazy" referrerPolicy="no-referrer" onLoad={e=>e.currentTarget.classList.add('ready')}/>
    return <Frame key={movie.id} movie={movie} offset={position(movie)}
      onDuration={seconds => setDurations(old => ({...old, [movie.id]:seconds}))}/>
  }
  function timeline(movie:Movie) {
    const duration = durations[movie.id]
    return duration && position(movie) > 0 ? <progress max={duration} value={position(movie)}/> : null
  }
  const elapsed = hero ? position(hero) : 0
  const finished = hero && durations[hero.id] && elapsed >= durations[hero.id] - 0.5
  const resume = elapsed > 0 && !finished
  return <>
    <section className="hero">
      {hero && frame(hero)}
      <div className="copy">
        <div className="eyebrow"><TvMinimalPlay size={17}/>
          {active ? 'Сейчас в кинозале' : resume ? 'Продолжить просмотр' : hero ? 'В медиатеке' : 'Совместный просмотр'}
        </div>
        <h1>{hero?.title ?? 'Что смотрим сегодня?'}</h1>
        {hero ? <>
          <div className="runtime"><Clock3 size={15}/>{stamp(elapsed)}
            {hero.rutube ? ' · RUTUBE' : durations[hero.id] ? ' / ' + stamp(durations[hero.id]) : ' · MP4'}
            {active && (room.state.playing ? ' · Идёт просмотр' : ' · На паузе')}
          </div>
          {timeline(hero)}
          <div className="actions">
            <button className="primary" onClick={() => select(hero.id, resume)}>
              <Play size={18} fill="currentColor"/>{active ? 'Вернуться в кинозал' : resume ? 'Продолжить' : 'Открыть в кинозале'}
            </button>
            {!active && resume && <button onClick={() => select(hero.id)}><RotateCcw size={17}/>С начала</button>}
          </div>
        </> : <>
          {addButton}
        </>}
      </div>
    </section>
    <section className="library">
      <div className="tools">
        <h2>Медиатека <span>{library.length}</span></h2>
        <button title="Обновить список" aria-label="Обновить список" onClick={refresh}><RefreshCw size={17}/></button>
        {hero && <>
          <label className="search"><Search size={17}/><input type="search" aria-label="Поиск по названию"
            placeholder="Найти фильм" value={query} onChange={e => setQuery(e.target.value)}/></label>
          <select aria-label="Сортировка" value={sort} onChange={e => setSort(e.target.value)}>
            <option value="recent">Недавние</option><option value="name">По названию</option>
          </select>
          {addButton}
        </>}
      </div>
      {!library.length ? null : !matches.length ? <p>Ничего не найдено</p> :
        <div className="movies">
          {matches.map(movie => <button key={movie.id} className="movie" onClick={() => select(movie.id)}>
            <span className="thumb">
              {frame(movie)}
              {movie.id === room.current && <span className="live">В кинозале</span>}
              <span className="length">{movie.rutube ? 'RUTUBE' : durations[movie.id] ? stamp(durations[movie.id]) : 'MP4'}</span>
              <Play className="hoverPlay" fill="white"/>
              {timeline(movie)}
            </span>
            <span className="title">{movie.title}</span>
          </button>)}
        </div>}
    </section>
    {!!history.length && !query && <section className="history">
      <h2>История просмотров</h2>
      {history.map(movie => <button key={movie.id} onClick={() => select(movie.id,true)}>
        <Film size={18}/><span className="title">{movie.title}</span>
        <small>{new Date(movie.progress!.watchedAt).toLocaleDateString('ru-RU')}</small>
        {stamp(position(movie))}<Play size={16}/>
      </button>)}
    </section>}
  </>
}
