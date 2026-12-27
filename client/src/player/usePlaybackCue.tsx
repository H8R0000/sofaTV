import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, RotateCw } from 'lucide-react'
import { seekCue } from './playbackControl.ts'

const icons={play:Play,pause:Pause,back:RotateCcw,forward:RotateCw}
type Cue={action:keyof typeof icons,label?:string}

// Одна подсказка на плеер. Повтор стрелки продлевает показ без повторной вспышки.
export function usePlaybackCue() {
  const [cue,setCue]=useState<Cue|null>(null)
  const [visible,setVisible]=useState(false)
  const timer=useRef<number|undefined>(undefined)
  useEffect(()=>()=>clearTimeout(timer.current),[])

  function show(action:Cue['action'],label?:string) {
    clearTimeout(timer.current)
    setCue({action,label})
    setVisible(true)
    timer.current=window.setTimeout(()=>setVisible(false),480)
  }

  function jump(from:number,to:number) {
    const label=seekCue(from,to)
    if (label) show(to>from?'forward':'back',label)
  }

  const Icon=cue && icons[cue.action]
  const indicator=Icon && <span className="playbackCue" data-action={cue.action}
    data-visible={visible || undefined} aria-hidden="true">
    <Icon size={cue.label?19:24} fill={cue.label?'none':'currentColor'}/>{cue.label}
  </span>
  return {show,jump,indicator}
}
