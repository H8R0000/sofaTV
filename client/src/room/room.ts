export type Pane='sidebar'|'chat'

export function signalBars(ping:number|null) {
  if (ping===null) return 0
  return ping<=80 ? 4 : ping<=150 ? 3 : ping<=250 ? 2 : 1
}

export function callPing(stats:RTCStatsReport) {
  let pairId:string|undefined
  const times=new Map<string,number>()
  stats.forEach((stat,id)=>{
    if (stat.type==='transport' && stat.selectedCandidatePairId) pairId=stat.selectedCandidatePairId
    if (stat.type==='candidate-pair' && Number.isFinite(stat.currentRoundTripTime) && stat.currentRoundTripTime>=0)
      times.set(id,stat.currentRoundTripTime)
  })
  const seconds=pairId ? times.get(pairId) : undefined
  return seconds===undefined ? null : Math.round(seconds*1000)
}

export function dragPanes(start:Record<Pane,number>,target:Pane|'corner',dx:number,dy:number) {
  return {
    ...(target!=='chat' && {sidebar:start.sidebar-dx}),
    ...(target!=='sidebar' && {chat:start.chat-dy})
  }
}

export function paneSize(pane:Pane,size:number,available:number) {
  const min=pane==='sidebar'?260:150
  const max=pane==='sidebar'?Math.min(560,available-560):available-260
  return Math.max(min,Math.min(max,Math.round(size)))
}

export function roomLabel(hostname:string) {
  if (['localhost','127.0.0.1','[::1]'].includes(hostname)) return 'Локально'
  return hostname.endsWith('.ts.net') ? 'Tailscale' : 'По сети'
}

export function canJoinCall(voice:string[],self:string,busy:boolean) {
  return !busy && !voice.includes(self) && !callAction(voice.length).disabled
}

export function callAction(voices:number) {
  if (voices>=2) return {label:'В звонке двое',disabled:true}
  return {label:voices ? 'Присоединиться' : 'Войти в звонок',disabled:false}
}
