export type Point={x:number,bottom:number}
export type Company='alone'|'pair'|'call'
type Outing='sit'|'sniff'|'walk'
export type Reaction='wave'|'love'|'happy'|'stretch'|'land'
type Activity={
  room:boolean, playing:boolean, still:boolean, near:boolean, idle:number, outing:Outing,
  carried?:boolean, falling?:boolean, reaction?:Reaction
}

export function pose({room,playing,still,near,carried,falling,idle,outing,reaction}:Activity) {
  if (carried) return 'carry'
  if (falling) return 'fall'
  if (room && playing && reaction!=='happy' && reaction!=='love') return 'sleep'
  if (reaction) return reaction
  if (room) return 'sit'
  if (idle>=60_000) return 'sleep'
  return still || near ? 'sit' : outing
}

export function greeting(before:Company,after:Company) {
  if (after==='call' && before!=='call') return 'love'
  if (before==='alone' && after==='pair') return 'wave'
}

export function nextOuting(previous:Outing,random=Math.random()):{action:Outing,duration:number} {
  if (previous!=='walk') return {action:'walk',duration:3200+random*4300}
  return random<.55 ? {action:'sniff',duration:1600} : {action:'sit',duration:1500+random*1800}
}

export function walk(x:number,direction:number,max:number,step:number) {
  const next=x+direction*step
  if (next>=max) return {x:max,direction:-1}
  if (next<=0) return {x:0,direction:1}
  return {x:next,direction}
}

export function place(x:number,bottom:number,width:number,height:number) {
  return {x:Math.max(0,Math.min(x,width)),bottom:Math.max(0,Math.min(bottom,height))}
}

export function lift(elapsed:number,distance:number) {
  if (distance>=5) return 12
  const t=Math.max(0,Math.min(1,(elapsed-260)/140))
  return 12*t*(2-t)
}

// Координата щенка — левый край кадра. При еде рот находится в 58 px от него.
export function floorEnd(width:number,bed:Point|null,bowl:Point|null) {
  if (bowl) return Math.max(0,bowl.x-46)
  return bed ? bed.x-56-40 : width
}

export function landing(x:number,width:number,bed:Point|null,bowl:Point|null):Point {
  if (bed && x>=bed.x-56) return bed
  if (bowl && x+40>=bowl.x+58-24) return bowl
  return place(x,0,floorEnd(width,bed,bowl),0)
}

export function mealStep(point:Point,bowl:Point,end:number,eaten:number,dt:number,reduced:boolean) {
  const done=eaten>=2400
  const target=done ? end : bowl.x
  const dx=target-point.x
  const step=dt*.2
  if (!reduced && (!eaten || done) && Math.abs(dx)>step) {
    const facing=Math.sign(dx)
    const x=point.x+facing*step
    const bottom=Math.max(0,point.bottom-dt*.05)
    return {action:'walk' as const,point:{x,bottom},facing,eaten}
  }
  if (done) return {action:'happy' as const,point:{x:end,bottom:0},facing:1,eaten}
  return {action:'eat' as const,point:bowl,facing:1,eaten:eaten+dt}
}

export function drop(from:Point,to:Point,elapsed:number,reduced=false) {
  const height=Math.max(0,from.bottom-to.bottom)
  const duration=Math.max(Math.sqrt(height/0.0025),from.x===to.x?0:120)
  if (reduced || elapsed>=duration) return to
  const t=elapsed/duration
  return {x:from.x+(to.x-from.x)*t*(2-t),bottom:from.bottom+(to.bottom-from.bottom)*t*t}
}
