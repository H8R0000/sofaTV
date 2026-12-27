import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { initial, type Snapshot } from '../../shared/playback.ts'
import { initialAmbience } from '../../shared/ambience.ts'

export class Room {
  id:string
  name:string
  current:string|null=null
  state=initial
  ambience=initialAmbience
  members=new Map<object,string>()
  watching=new Set<string>()
  pending:{token:string, waiting:Set<string>, timer:NodeJS.Timeout}|null=null
  cancelStart() {
    if (this.pending) clearTimeout(this.pending.timer)
    this.pending=null
  }
  voice=new Set<string>()
  invitation:NonNullable<Snapshot['invitation']>|null=null
  private ringTimer?:NodeJS.Timeout
  private temporaryCaller=false
  invite(from:string,to:string,expired:()=>void) {
    this.temporaryCaller=!this.voice.has(from)
    this.voice.add(from)
    this.invitation={id:crypto.randomUUID(),from,to}
    this.ringTimer=setTimeout(()=>{
      this.endInvitation()
      expired()
    },30000).unref()
  }
  endInvitation(accepted=false) {
    const call=this.invitation
    clearTimeout(this.ringTimer)
    this.invitation=null
    if (call && this.temporaryCaller && !accepted) this.leaveCall(call.from)
  }
  presenter:string|null=null
  leaveCall(self:string) {
    if (this.invitation?.from===self) this.endInvitation(true)
    this.voice.delete(self)
    if (this.presenter===self) this.presenter=null
  }
  chat:Snapshot['chat']=[]
  constructor(id:string,name:string) {
    this.id=id
    this.name=name
  }
}

export function openRooms(folder:string) {
  const file=join(folder,'.sofatv-rooms.json')
  const rooms=new Map([['main',new Room('main','Общая')]])
  if (existsSync(file)) {
    for (const [id,name] of JSON.parse(readFileSync(file,'utf8'))) {
      if (typeof id==='string' && /^[a-f0-9-]{36}$/.test(id) && typeof name==='string')
        rooms.set(id,new Room(id,name))
    }
  }
  function create(value:string) {
    const name=value.trim()
    if (!name || name.length>40) throw new Error('Название от 1 до 40 символов')
    if ([...rooms.values()].some(r=>r.name.toLowerCase()===name.toLowerCase()))
      throw new Error('Такая комната уже есть')
    const room=new Room(crypto.randomUUID(),name)
    const entries=[...rooms.values(),room].map(r=>[r.id,r.name])
    try {
      writeFileSync(file+'.tmp',JSON.stringify(entries))
      renameSync(file+'.tmp',file)
    } catch { throw new Error('Не удалось сохранить комнату') }
    rooms.set(room.id,room)
    return room
  }
  return {rooms,create}
}
