type Activity={
  room:boolean, playing:boolean, still:boolean, near:boolean, pet:boolean, carried:boolean, idle:number, elapsed:number
}

export function pose({room,playing,still,near,pet,carried,idle,elapsed}:Activity) {
  if (carried) return 'carry'
  if (pet) return 'happy'
  if (room) return playing?'sleep':'sit'
  if (idle>=60_000) return 'sleep'
  if (still || near || elapsed%12_000<3000) return 'sit'
  return 'walk'
}

export function walk(x:number,direction:number,max:number,step:number) {
  const next=x+direction*step
  if (next>=max) return {x:max,direction:-1}
  if (next<=0) return {x:0,direction:1}
  return {x:next,direction}
}

export function place(x:number,bottom:number,width:number,height:number) {
  return {x:Math.max(0,Math.min(x,width)),bottom:bottom<16?0:Math.max(0,Math.min(bottom,height))}
}
