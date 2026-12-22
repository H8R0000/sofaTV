import { useEffect, useState } from 'react'
import { HardDrive } from 'lucide-react'
import { GiB } from '../../../shared/storage.ts'

export function Storage({revision}:{revision:number}) {
  const [disk,setDisk]=useState<{total:number,free:number}|null>(null)
  useEffect(()=>{
    const request=new AbortController()
    async function read() {
      try {
        const res=await fetch('/video/storage',{signal:request.signal})
        if (!res.ok) throw new Error()
        setDisk(await res.json())
      } catch { if(!request.signal.aborted) setDisk(null) }
    }
    void read()
    const timer=setInterval(read,30000)
    return ()=>{clearInterval(timer);request.abort()}
  },[revision])
  if (!disk) return <small>Данные о диске недоступны</small>
  const format=(bytes:number)=>(bytes/GiB).toLocaleString('ru',{maximumFractionDigits:1})
  const low=disk.free<30*GiB
  return <div className={'storage'+(low?' low':'')}>
    <HardDrive size={19}/><div>
      <small>{low?'Мало места':'Диск сервера'}<b>Свободно {format(disk.free)} ГиБ <br/>из {format(disk.total)} ГиБ</b></small>
      <progress aria-label="Занято на диске сервера" value={disk.total-disk.free} max={disk.total}/>
    </div>
  </div>
}
