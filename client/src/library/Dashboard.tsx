import { useState, type ReactNode } from 'react'
import { Link2, Search } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { Downloads } from '../downloads/Downloads'
import { Home } from './Home'
import { Storage } from './Storage'
type Props = {
  room: Snapshot
  tab: string
  revision:number
  previews: boolean
  upload: ReactNode
  refresh: ()=>void
  select: (id:string,resume?:boolean)=>void
  link: ()=>void
}

export function Dashboard({room,tab,revision,previews,upload,refresh,select,link}:Props) {
  const [search,showSearch]=useState(false)
  const library=tab==='library'
  return <div className="shelf">
      <div className="shelfHeading">
        <h1>{library?'Медиатека':tab==='downloads'?'Загрузки':'История'}</h1>
        {tab!=='history' && <Storage revision={revision+room.movies.length}/>}
        {library && <button aria-label="Поиск" aria-pressed={search} onClick={()=>showSearch(!search)}><Search size={20}/></button>}
      </div>
      {tab!=='history' && <div className="quick">
        <Downloads page={tab==='downloads'}/>
        {library && <>
          <button onClick={link}><Link2 size={18}/>Открыть ссылку</button>
          {upload}
        </>}
      </div>}
      {tab!=='downloads' && <Home room={room} select={select} previews={previews} refresh={refresh}
        searching={search} historyOnly={tab==='history'}/>}
  </div>
}
