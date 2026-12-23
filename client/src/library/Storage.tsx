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
  const total='Диск сервера · '+format(disk.total)+' ГиБ'
  return <small className={'storage'+(low?' low':'')} title={total}>
    <HardDrive size={16}/>{low?'Мало места ·':'Свободно'} {format(disk.free)} ГиБ
  </small>
}
