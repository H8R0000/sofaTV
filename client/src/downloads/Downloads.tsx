import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDownToLine, Pause, Play, Trash2 } from 'lucide-react'
import { estimate, type Download, type DownloadState } from '../../../shared/downloads.ts'
import { canFit, GiB } from '../../../shared/storage.ts'
import { Dialog } from '../ui/Dialog'
import './downloads.css'

const endpoint='/video/downloads/state'
const labels={metadata:'Получение списка файлов',select:'Выберите серии',running:'Скачивание',paused:'Пауза',publishing:'Перенос в медиатеку',canceling:'Отмена'}
const format=(bytes:number)=>bytes<GiB ? Math.ceil(bytes/1024**2)+' МиБ' : (bytes/GiB).toFixed(1)+' ГиБ'

function Selection({job,free,busy,start}:{job:Download,free:number,busy:boolean,start:(indices:number[])=>void}) {
  const [indices,set]=useState<number[]>([])
  const chosen=job.files.filter(f=>indices.includes(f.index))
  const need=estimate(chosen)
  const fits=canFit(free,need)
  return <>
    <button onClick={()=>set(indices.length===job.files.length?[]:job.files.map(f=>f.index))}>
      {indices.length===job.files.length?'Снять выбор':'Выбрать все'}
    </button>
    <div className="episodeFiles">
      {job.files.map(f=><label key={f.index}>
        <input type="checkbox" checked={indices.includes(f.index)} onChange={e=>set(e.target.checked?[...indices,f.index]:indices.filter(i=>i!==f.index))}/>
        <span title={f.name}>{f.name}</span><small>{format(f.size)}</small>
      </label>)}
    </div>
    <small>Свободно {format(free)} · С обработкой ≈ {format(need)}</small>
    {!fits && <p role="alert">Оставьте на диске 20 ГиБ.</p>}
    <button className="primary" disabled={busy || !chosen.length || !fits} onClick={()=>start(indices)}>
      Скачать · {format(chosen.reduce((n,f)=>n+f.size,0))}
    </button>
  </>
}

export function Downloads({page,menu}:{page:boolean,menu:HTMLDivElement|null}) {
  const [state,set]=useState<DownloadState>()
  const [open,show]=useState(false)
  const [error,warn]=useState('')
  const [busy,lock]=useState(false)
  const seq=useRef(0)
  useEffect(()=>{
    if (busy || state?.enabled===false) return
    async function read() {
      const n=++seq.current
      try {
        const res=await fetch(endpoint)
        if (!res.ok) throw Error()
        const data=await res.json()
        if (n===seq.current) set(data)
      } catch { if(n===seq.current) warn('Связь с сервером потеряна') }
    }
    void read()
    const timer=setInterval(read,3000)
    return ()=>{seq.current++;clearInterval(timer)}
  },[busy,state?.enabled])
  if (!state?.enabled) {
    const reason=state?'qBittorrent не подключён':error || 'Подключение…'
    const disabled=<span className="torrentUnavailable" title={reason}>
      <button disabled aria-description={reason}><ArrowDownToLine size={17}/>Скачать торрент</button>
    </span>
    return page ? <>{disabled}<p>{reason}</p></> : menu && createPortal(disabled,menu)
  }
  const {job,demo}=state
  async function send(action:string,params:object={}) {
    lock(true)
    warn('')
    try {
      const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,id:job?.id,...params})})
      const data=await res.json()
      if (!res.ok) return warn(data.error || 'Команда не выполнена')
      set(data)
      if (action!=='add') show(false)
    } catch {warn('Сервер недоступен')} finally {lock(false)}
  }
  const status=job && labels[job.phase]
  const trigger=<button className={page?'primary':undefined} onClick={()=>{
    if (!page) menu?.hidePopover()
    warn('')
    show(true)
  }}><ArrowDownToLine size={17}/>{demo?'Торрент · Демо':'Скачать торрент'}</button>
  return <section className="downloads">
    {page?trigger:menu && createPortal(trigger,menu)}
    {page && !job && <p>Нет активных загрузок</p>}
    {job && <button className="downloadStatus" onClick={()=>show(true)}>
      <span className="title">{job.title}</span>
      <small>{state.error || status} {Math.round(job.progress*100)}%</small>
      <progress value={job.progress}/>
    </button>}
    {open && <Dialog title={job?status!:'Добавить торрент'} close={()=>show(false)}>
      <div className="torrentForm">
        {demo && <small>Демо · Локальные тестовые серии без подключения к сети</small>}
        {!job ? <form onSubmit={e=>{e.preventDefault();void send('add',{magnet:new FormData(e.currentTarget).get('magnet')})}}>
          <input required name="magnet" placeholder="magnet:?xt=…" aria-label="Magnet-ссылка"
            defaultValue={demo?'magnet:?xt=urn:btih:'+'a'.repeat(40):''}/>
          <button className="primary" disabled={busy}>Получить список</button>
        </form> : <>
          <b>{job.title}</b>
          {job.phase==='select' && <Selection key={job.id} job={job} free={state.free} busy={busy} start={indices=>send('start',{indices})}/>}
          {job.phase==='running' && <button disabled={busy} onClick={()=>send('pause')}><Pause size={16}/>Пауза</button>}
          {job.phase==='paused' && <button disabled={busy} onClick={()=>send('resume')}><Play size={16}/>Продолжить</button>}
          {!['publishing','canceling'].includes(job.phase) && <button disabled={busy} onClick={()=>{
            if(confirm('Удалить загрузку и её файлы из qBittorrent?')) void send('cancel')
          }}><Trash2 size={16}/>Отменить загрузку</button>}
        </>}
        {(error || state.error) && <p role="alert">{error || state.error}</p>}
      </div>
    </Dialog>}
  </section>
}
