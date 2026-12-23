import { existsSync, readdirSync, readFileSync, writeFileSync, renameSync, statfsSync, statSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { initial, positionAt, subtitleCodes, type Movie } from '../../shared/playback.ts'
import type { Room } from '../room/rooms.ts'
import { openHistory } from './history.ts'
import { rutubeInfo } from './rutube.ts'

export type Library = ReturnType<typeof openLibrary>

export function openLibrary(folder: string, rooms: Map<string, Room>, lookup = rutubeInfo) {
  const files = new Map<string, string>()
  const imports=new Map<string,Movie>()
  function storage() {
    const {bsize,bavail,blocks}=statfsSync(folder)
    return {free:bavail*bsize,total:blocks*bsize}
  }
  let movies: Movie[] = []
  const history = openHistory(folder)
  const linksFile = resolve(folder, '.sofatv-links.json')
  const saved = new Map<string,string>()
  const titles = new Map<string,string>()
  const posters = new Map<string,string>()
  try {
    if (existsSync(linksFile)) {
      for (const [id,title] of JSON.parse(readFileSync(linksFile,'utf8'))) {
        if (/^rutube:[a-f0-9]{32}$/.test(id) && typeof title === 'string') saved.set(id,title)
      }
    }
  } catch {
    console.warn('Не удалось прочитать сохранённые ссылки')
  }
  function saveLink(id:string, title:string) {
    const next = new Map(saved).set(id,title)
    writeFileSync(linksFile + '.tmp', JSON.stringify([...next]))
    renameSync(linksFile + '.tmp', linksFile)
    saved.set(id,title)
  }

  function updateLink(id: string, title?: string) {
    const movie = movies.find(m => m.id === id && m.rutube)
    if (!movie) return false
    if (title !== undefined) {
      if (!title || title === movie.title) return false
      titles.set(id, title)
      movie.title = title
      if (!movie.saved) return true
    } else if (movie.saved) return true
    saveLink(id, movie.title)
    movie.saved = true
    return true
  }

  function addLink(id: string) {
    if (movies.some(m => m.id === id)) return
    const rutube = id.slice(7)
    const progress = history.get(id)
    const title = [titles.get(id),progress?.title,saved.get(id)]
      .find(t=>t && !/^RUTUBE · [a-f0-9]{8}$/i.test(t) && t !== 'Видео RUTUBE') ?? 'Видео RUTUBE'
    movies.push({id, rutube, title, poster:posters.get(id), saved:saved.has(id), progress})
  }
  function remember({state,current}:Room) {
    const movie = movies.find(m => m.id === current)
    if (!movie) return
    const position = positionAt(state, Date.now())
    if (!position && !movie.progress) return
    movie.progress = {position, watchedAt: Date.now(), title:movie.rutube ? movie.title : undefined}
    history.save(movie.rutube ? movie.id : files.get(movie.id)!, movie.progress)
  }

  function select(r:Room, id: string | null, resume = false) {
    if (id === r.current) return
    r.cancelStart()
    remember(r)
    r.current = id
    movies = movies.filter(m => !m.rutube || m.saved || m.progress || [...rooms.values()].some(other=>other.current===m.id))
    const position = resume ? movies.find(m => m.id === id)?.progress?.position ?? 0 : 0
    r.state = {...initial, position, revision: r.state.revision + 1}
  }

  function scan(prefix='',entries=new Set<string>()) {
    for (const entry of readdirSync(resolve(folder,prefix),{withFileTypes:true})) {
      if (entry.name.startsWith('.') || entry.name.includes('.hls.tmp-')) continue
      const name=prefix+entry.name
      if (entry.isFile()) entries.add(name)
      else if (entry.isDirectory()) {
        if (name.endsWith('.hls')) {
          if (existsSync(resolve(folder,name,'master.m3u8'))) entries.add(name)
        } else scan(name+'/',entries)
      }
    }
    return entries
  }
  function refresh() {
    const ids = new Map([...files].map(([id,name]) => [name,id]))
    const entries=scan()
    for (const name of imports.keys()) if (!entries.has(name)) imports.delete(name)
    files.clear()
    movies = []
    for (const name of entries) {
      if (!/\.(mp4|mkv)$/i.test(name)) continue
      const title=basename(name).slice(0,-4).replace(/^movie-[a-f0-9-]{36}-?/i,'')
      if (/\.mkv$/i.test(name)) {
        const item=imports.get(name) ?? {id:crypto.randomUUID(),title,pending:true}
        imports.set(name,item)
        movies.push(item)
        continue
      }
      const id = ids.get(name) ?? crypto.randomUUID()
      files.set(id, name)
      const tracks:string[]=subtitleCodes.filter(code=>entries.has(name+'.'+code+'.vtt'))
      for (const entry of entries) {
        if (!entry.startsWith(name+'.') || !entry.endsWith('.vtt')) continue
        const code=entry.slice(name.length+1,-4)
        if (/^[a-z]{2,3}(?:\.forced)?(?:\.\d+)?$/.test(code) && !tracks.includes(code)) tracks.push(code)
      }
      const {size,mtimeMs}=statSync(resolve(folder,name))
      movies.push({id, title: title || 'Видео · ' + name.slice(6,12), bytes:size,modified:mtimeMs,
        stream:entries.has(name+'.hls') || undefined, subtitles:tracks.length ? tracks : undefined, progress:history.get(name)})
    }
    for (const id of saved.keys()) addLink(id)
    for (const id of history.keys()) if (/^rutube:[a-f0-9]{32}$/.test(id)) addLink(id)
    for (const r of rooms.values()) {
      if (r.current?.startsWith('rutube:')) addLink(r.current)
      else if (r.current && !files.has(r.current)) select(r,null)
    }
  }

  const checked = new Map<string,number>()
  let loading = false
  async function loadCovers(hasClients: () => boolean, broadcast: () => void) {
    if (loading) return
    loading = true
    try {
      while (hasClients()) {
        const pending = movies.filter(m=>m.rutube && (checked.get(m.id) ?? 0) <= Date.now())
        const item = pending.find(m=>[...rooms.values()].some(r=>r.current===m.id)) ?? pending[0]
        if (!item?.rutube) break
        const {id,rutube} = item
        const info = await lookup(rutube)
        checked.set(id,Date.now()+(info ? 3600000 : 60000))
        const movie = movies.find(m=>m.id===id)
        if (!info || !movie) continue
        titles.set(id,info.title)
        movie.title = info.title
        if (info.poster) {
          posters.set(id,info.poster)
          movie.poster = info.poster
        }
        if (movie.progress && movie.progress.title !== info.title) {
          movie.progress = {...movie.progress,title:info.title}
          history.save(id,movie.progress)
        }
        if (movie.saved && saved.get(id)!==info.title) {
          try { saveLink(id,info.title) } catch { console.warn('Не удалось сохранить название RUTUBE') }
        }
        broadcast()
      }
    } finally { loading = false }
  }

  refresh()
  return {
    folder, files, imports, storage, refresh, remember, select,
    forget: (name:string)=>history.save(name),
    inUse: (id:string)=>[...rooms.values()].some(room=>room.current===id),
    get movies() { return movies },
    addLink, updateLink, loadCovers
  }
}
