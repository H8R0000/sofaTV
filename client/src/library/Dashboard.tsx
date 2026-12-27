import { useState, type ReactNode } from 'react'
import { ArrowLeft, Ellipsis, History, Link2, Plus, RefreshCw } from 'lucide-react'
import type { Snapshot } from '../../../shared/playback.ts'
import { Downloads } from '../downloads/Downloads'
import { Home } from './Home'
import { Storage } from './Storage'
import { IconButton } from '../ui/IconButton'
type Props = {
  room: Snapshot
  tab: string
  revision:number
  upload: ReactNode
  progress:number|null
  refresh: ()=>void
  prioritize: (id:string)=>void
  select: (id:string,resume?:boolean)=>void
  link: ()=>void
}

function LibraryMenu({id,children,target}:{id:string,children:ReactNode,target?:(el:HTMLDivElement|null)=>void}) {
  return <div id={id} ref={target} className="libraryMenu" popover="auto"
    onBeforeToggle={event=>{
      if (event.newState!=='open') return
      const menu=event.currentTarget
      const anchor=menu.previousElementSibling!.getBoundingClientRect()
      menu.style.right=Math.max(8,Math.min(window.innerWidth-220,window.innerWidth-anchor.right))+'px'
      menu.style.top=Math.max(8,Math.min(window.innerHeight-164,anchor.bottom+6))+'px'
    }}
    onClick={event=>{
      if ((event.target as Element).closest('button,a')) event.currentTarget.hidePopover()
    }}>{children}</div>
}

export function Dashboard({room,tab,revision,upload,progress,refresh,prioritize,select,link}:Props) {
  const [menu,setMenu]=useState<HTMLDivElement|null>(null)
  const library=tab==='library'
  const empty=!room.current && !room.presenter && !room.movies.some(m=>!m.pending && (!m.rutube || m.saved || m.progress))
  return <div className="shelf">
      <div className="shelfHeading">
        {tab==='history' && <a href="#/library" title="В медиатеку" aria-label="В медиатеку"><ArrowLeft size={20}/></a>}
        <h1>{library?'Медиатека':tab==='downloads'?'Загрузки':'История'}</h1>
        {tab!=='history' && <Storage revision={revision+room.movies.length}/>}
        {library && <>
          <IconButton popoverTarget="libraryMore" label="Ещё"><Ellipsis size={20}/></IconButton>
          <LibraryMenu id="libraryMore">
            <a href="#/history"><History size={17}/>История</a>
            <button onClick={refresh}><RefreshCw size={17}/>Обновить список</button>
          </LibraryMenu>
          <button popoverTarget="libraryAdd" className={empty?'addMedia primary':'addMedia'} title="Добавить" aria-label="Добавить">
            <Plus size={18}/><span>Добавить</span>
          </button>
          <LibraryMenu id="libraryAdd" target={setMenu}>
            {upload}
            <button onClick={link}><Link2 size={17}/>Открыть ссылку</button>
          </LibraryMenu>
        </>}
      </div>
      {tab!=='history' && <div className="quick">
        {progress!==null && <small role="status">Загружаем файл · {progress}%</small>}
        <Downloads page={tab==='downloads'} menu={menu}/>
      </div>}
      {tab!=='downloads' && <Home room={room} select={select} refresh={refresh} prioritize={prioritize}
        historyOnly={tab==='history'}/>}
  </div>
}
