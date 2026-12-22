import type { bufferSegments } from './playbackControl.ts'

type Props = {
  segments: ReturnType<typeof bufferSegments>
  duration: number
  shown: number
  label: string
  drag: number | null
  setDrag: (position: number | null) => void
  seek: (position: number) => void
}

export function Timeline({segments,duration,shown,label,drag,setDrag,seek}:Props) {
  return <div className="timeline">
    <div className="rail" aria-hidden="true">
      {segments.map(({left,width},i)=><span key={i} style={{left:left+'%',width:width+'%'}}/>)}
      <span className="played" style={{width:(duration ? 100*shown/duration : 0)+'%'}}/>
    </div>
    <input data-timeline aria-label="Позиция" aria-valuetext={label} type="range" min="0" max={duration} step="0.1" value={shown}
      onChange={e => setDrag(Number(e.target.value))}
      onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerUp={e=>{seek(Number(e.currentTarget.value));setDrag(null)}}
      onPointerCancel={()=>setDrag(null)}
      onKeyUp={()=>{if(drag!==null) seek(drag);setDrag(null)}}
      onBlur={()=>setDrag(null)}/>
  </div>
}
