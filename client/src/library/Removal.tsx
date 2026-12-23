import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { removalSummary } from './catalog.ts'
import type { Movie } from '../../../shared/playback.ts'

export type Selection={label:string,ids:string[]}

export function Remove({label,movies,choose}:{label:string,movies:Movie[],choose:(selection:Selection)=>void}) {
  if (movies.some(m=>m.rutube || (m.pending && !m.problem))) return null
  const title='Удалить '+label
  return <button className="removeVideo" title={title} aria-label={title}
    onClick={()=>choose({label,ids:movies.map(m=>m.id)})}><Trash2 size={17}/></button>
}

export function Removal({selection,close,done}:{selection:Selection,close:()=>void,done:()=>void}) {
  const [preview,setPreview]=useState<{version:string,bytes:number}>()
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const {ids,label}=selection
  async function request(version?:string) {
    const response=await fetch('/video/removal',{
      method:version?'DELETE':'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ids,version})
    }).catch(()=>{throw new Error('Нет связи с сервером. Обновите медиатеку')})
    const result=await response.json().catch(()=>{throw new Error('Сервер не поддерживает удаление')})
    if (!response.ok) throw new Error(result.error)
    return result
  }
  useEffect(()=>{
    request().then(setPreview).catch(e=>setError(e.message))
  },[])
  async function confirm() {
    if (!preview || busy) return
    setBusy(true)
    try { await request(preview.version); done() }
    catch (e) { setError((e as Error).message); setBusy(false) }
  }
  return <Dialog title="Удалить навсегда?" close={close}>
    <strong>{label}</strong>
    {error ? <p role="alert">{error}</p> : preview ? <>
      <small className="removalSize">{removalSummary(ids.length,preview.bytes)}</small>
      <p>Файлы и история исчезнут <strong>у всех</strong>.</p>
    </> : <p>Считаем размер…</p>}
    <div className="actions">
      <button disabled={busy} onClick={close}>{error?'Закрыть':'Отмена'}</button>
      {!error && <button className="primary" disabled={!preview || busy} onClick={confirm}>
        {busy?'Удаляем…':'Удалить'}
      </button>}
    </div>
  </Dialog>
}
