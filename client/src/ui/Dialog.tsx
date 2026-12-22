import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Dialog({title,close,children}:{title:string,close:()=>void,children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current?.showModal()},[])
  return <dialog className="catalogDialog" aria-label={title} ref={ref} onCancel={close}
    onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <div>
      <div className="dialogTitle"><h2>{title}</h2><button aria-label="Закрыть" onClick={close}><X size={20}/></button></div>
      {children}
    </div>
  </dialog>
}
