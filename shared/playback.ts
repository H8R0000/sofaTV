import type { Ambience } from './ambience.ts'

export type Playback = {
  playing: boolean
  position: number
  updatedAt: number
  revision: number
  action?: Command['type']
}
export type Command = { type: 'play' | 'pause' } | { type: 'seek', position: number }
export type BufferCommand = {type:'prepare'} | {type:'ready',token:string}
export type Progress = { position: number, watchedAt: number, title?: string }
export const subtitleCodes=['ru','ru.forced','en'] as const
export type SubtitleCode=string
export type Conversion = { percent:number, completed:number, remaining?:number, average?:number }
export type Movie = { id: string, title: string, progress?: Progress, rutube?: string, saved?: boolean, poster?:string, bytes?:number, modified?:number, subtitles?:SubtitleCode[], stream?:boolean, pending?:boolean, stage?:string, problem?:string, conversion?:Conversion, priority?:boolean }
export type Presence = {
  id:string, name:string, avatar?:number, inRoom?:boolean, watching?:boolean, callId?:string
  status:'offline'|'away'|'online'|'library'|'room'|'watching'|'call'|'sharing'
}
export type Snapshot = {
  ambience?:Ambience
  invitation?:{id:string,from:string,to:string}|null
  reserved?:boolean
  presence?:Presence[]
  profileId?:string
  remoteProfile?:boolean
  state: Playback, serverNow:number, names:string[], viewers: number, current: string | null, movies: Movie[]
  self:string, members:string[], preparing:string|null
  avatars?:(number|null)[]
  roomId:string|null, rooms:{id:string,name:string,count:number,current?:string|null}[], created?:string
  voice:string[]
  presenter?:string|null
  chat:{id:number,author:string,profileId?:string,name:string,text:string,avatar?:number}[]
}

export function localPlayback(state:Playback, serverNow:number, now:number):Playback {
  return {...state, updatedAt:now - (serverNow - state.updatedAt)}
}

export const initial: Playback = { playing: false, position: 0, updatedAt: 0, revision: 0 }

export function positionAt(state: Playback, now: number) {
  return state.position + (state.playing ? Math.max(0, now - state.updatedAt) / 1000 : 0)
}

export function isNewer(current: Playback | null, incoming: Playback) {
  return !current || incoming.revision > current.revision
}

export function applyCommand(state: Playback, input: unknown, now: number): Playback {
  if (!input || typeof input !== 'object' || !('type' in input)) return state
  let position = positionAt(state, now)
  let playing = state.playing
  if (input.type === 'seek') {
    if (!('position' in input) || typeof input.position !== 'number'
      || !Number.isFinite(input.position) || input.position < 0) return state
    position = input.position
  } else if (input.type === 'play' || input.type === 'pause') {
    playing = input.type === 'play'
  } else return state
  return { position, playing, updatedAt: now, revision: state.revision + 1, action:input.type }
}
