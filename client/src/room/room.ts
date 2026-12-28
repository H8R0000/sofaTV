import type { Presence, Snapshot } from '../../../shared/playback.ts'

export function pageFor(hash:string) {
  const path=hash.slice(2)
  return path==='settings' ? path : catalogTab(path) ?? 'room'
}

type DialRoom=Pick<Snapshot,'self'|'profileId'|'voice'|'reserved'|'invitation'|'presence'>

export function canDial(room:DialRoom,person:Presence) {
  return room.invitation===null && !room.reserved && person.id!==(room.profileId ?? room.self)
    && person.status!=='offline' && !person.callId && !room.voice.some(id=>id!==room.self)
}

export function dialTargets(room:DialRoom) {
  return room.presence?.filter(person=>canDial(room,person)) ?? []
}

export function withNicknames<T extends Pick<Snapshot,'self'|'profileId'|'presence'|'members'|'names'|'chat'>>(
  room:T, read:(id:string)=>string|null
) {
  const me=room.profileId ?? room.self
  const aliases=new Map<string,string|null>()
  const calls=new Map<string,string>()
  function nickname(id:string) {
    if (id===me) return
    if (!aliases.has(id)) aliases.set(id,read(id))
    return aliases.get(id)
  }
  const presence=room.presence?.map(person=>{
    const name=nickname(person.id)
    if (!name) return person
    if (person.callId) calls.set(person.callId,name)
    return {...person,name}
  })
  const names=room.names.map((name,i)=>calls.get(room.members[i]) ?? name)
  const chat=room.chat.map(line=>{
    const name=line.profileId ? nickname(line.profileId) : calls.get(line.author)
    return name ? {...line,name} : line
  })
  return {...room,presence,names,chat}
}

export function catalogTab(tab:string) {
  return tab==='library' || tab==='history' || tab==='downloads' ? tab : null
}

export function roomPeople(people:Presence[]) {
  const active=people.filter(p=>p.status!=='offline')
  return {
    count:active.length,
    online:active.filter(p=>!p.callId),
    calls:active.flatMap(p=>p.callId?[p.callId]:[])
  }
}

export function couchScene(people:Presence[],place:'library'|'room'='library') {
  const online=people.filter(p=>place==='room' ? p.inRoom || p.status==='room' : p.status!=='offline')
  if (!online.length) return place==='room'?'solo':'empty'
  if (online.length===1) return online[0].watching?'soloSleep':'solo'
  if (online.some(p=>p.watching)) return 'sleep'
  return online.filter(p=>p.callId).length>=2?'call':'pair'
}

export function presenceLabel(status:Presence['status'],watching:boolean|undefined,title?:string) {
  const movie=title ? 'Смотрит «'+title+'»' : 'Смотрит фильм'
  return {
    offline:'Не в сети',away:'Нет на месте',online:'В сети',library:'В медиатеке',
    room:'В комнате',watching:movie,call:watching?'В звонке · '+movie:'В звонке',sharing:'Показывает экран'
  }[status]
}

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

export function navigationMax(width:number,threeColumns:boolean) {
  // Оставляем место для рабочей области, разделителя и панели комнаты.
  const reserved=480+(threeColumns?261:0)
  return Math.max(220,Math.min(420,Math.floor(width*.35),width-reserved))
}

export function sidebarWidth(total:number,saved:number,presence=false) {
  const desired=saved || Math.max(260,Math.min(350,total*0.23))
  return paneSize('sidebar',desired,total,presence)
}

export function paneSize(pane:Pane,size:number,available:number,presence=false) {
  const min=pane==='chat'?226:presence?200:260
  const max=pane==='chat'?available-260:Math.min(560,Math.max(260,available-560))
  return Math.max(min,Math.min(max,Math.round(size)))
}

export function callingElsewhere(room:Snapshot) {
  const callId=room.presence?.find(p=>p.id===room.profileId)?.callId
  return !!callId && callId!==room.self
}

export function canJoinCall(voice:string[],self:string,busy:boolean,elsewhere=false) {
  return !busy && !voice.includes(self) && !callAction(voice.length,elsewhere).disabled
}

export function micMuted(saved:string|null) {
  return saved!=='1'
}

export function autoJoin(hungUp:boolean,reserved:boolean) {
  return !hungUp && !reserved
}

export function callAction(voices:number,elsewhere=false) {
  if (elsewhere) return {label:'Вы уже в звонке',disabled:true}
  if (voices>=2) return {label:'В звонке двое',disabled:true}
  return {label:voices ? 'Присоединиться' : 'Войти в звонок',disabled:false}
}
