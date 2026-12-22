export type Pane='sidebar'|'chat'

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

export function callAction(viewers:number, voices:number) {
  if (viewers<2) return {label:'Ждём собеседника',disabled:true}
  if (voices>=2) return {label:'В звонке двое',disabled:true}
  return {label:voices ? 'Присоединиться' : 'Войти в звонок',disabled:false}
}
