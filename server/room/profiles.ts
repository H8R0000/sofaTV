import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Presence } from '../../shared/playback.ts'
import type { Room } from './rooms.ts'

type Profile=Pick<Presence,'id'|'name'|'avatar'>
export type Session={
  self:string, r:Room, profile:Profile, idle:boolean, library:boolean, browser?:string
}

export function openProfiles(folder?:string) {
  const file=folder && join(folder,'.sofatv-profiles.json')
  const saved=new Map<string,Profile>(file && existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : [])
  const pending=new Map<string,Profile>()

  function connect(login:unknown,self:string,name:string):{key?:string,profile:Profile} {
    if (!file || typeof login!=='string' || !login.trim()) return {profile:{id:self,name}}
    const key=createHash('sha256').update(login.trim()).digest('hex')
    const profile=saved.get(key) ?? pending.get(key) ?? {id:crypto.randomUUID(),name}
    if (!saved.has(key)) pending.set(key,profile)
    return {key,profile}
  }

  function update(key:string|undefined,profile:Profile,next:Profile,initial:boolean) {
    if (file && key) {
      if (initial && saved.has(key)) return
      const entries=new Map(saved).set(key,next)
      writeFileSync(file+'.tmp',JSON.stringify([...entries]),{mode:0o600})
      renameSync(file+'.tmp',file)
      saved.set(key,profile)
      pending.delete(key)
    }
    Object.assign(profile,next)
  }
  return {connect,update,saved}
}

const priority=['offline','away','online','library','room','watching','call','sharing']

function activity({self,r,idle,library}:Session,room:Room,watching:boolean):Presence['status'] {
  if (r!==room) return 'online'
  if (r.presenter===self) return 'sharing'
  if (r.voice.has(self)) return 'call'
  if (watching) return 'watching'
  if (idle) return 'away'
  if (r.watching.has(self)) return 'room'
  return library?'library':'online'
}

export function presence(room:Room,sessions:Iterable<Session>,saved:Iterable<Profile>) {
  const people=new Map<string,Presence>()
  for (const profile of saved) people.set(profile.id,{...profile,status:'offline'})
  for (const session of sessions) {
    const {profile}=session
    const inRoom=session.r===room && room.watching.has(session.self)
    const watching=inRoom && !!room.current && room.state.playing
    const status=activity(session,room,watching)
    const person=people.get(profile.id) ?? {...profile,status}
    if (priority.indexOf(person.status)<priority.indexOf(status)) person.status=status
    if (inRoom) person.inRoom=true
    if (watching) person.watching=true
    if (status==='sharing' || (status==='call' && !person.callId)) person.callId=session.self
    people.set(profile.id,person)
  }
  return [...people.values()]
}
