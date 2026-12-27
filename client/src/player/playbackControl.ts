import { positionAt, type Playback } from '../../../shared/playback.ts'

export function seekCue(from:number,to:number) {
  const seconds=Math.round(Math.abs(to-from)*10)/10
  if (!Number.isFinite(seconds) || !seconds) return null
  return (to>from?'+':'−')+String(seconds).replace('.',',')+' с'
}

export function shortcut(key:string,current:number,duration:number,protectedFocus:boolean,repeat:boolean) {
  if (protectedFocus || !duration) return null
  if (key==='ArrowUp') return {volumeDelta:0.05}
  if (key==='ArrowDown') return {volumeDelta:-0.05}
  if (key===' ' && !repeat) return 'toggle'
  if (key==='ArrowLeft') return Math.max(0,current-5)
  if (key==='ArrowRight') return Math.min(duration,current+5)
  return null
}

export function adjustVolume(current:number,delta:number) {
  return Math.min(1,Math.max(0,Math.round((current+delta)*100)/100))
}

export interface VideoPlayer {
  play(): Promise<void>
  pause(): void
  seek(seconds: number): void
  getCurrentTime(): number
  getDuration(): number
  isPlaying(): boolean
  isReady(): boolean
}

export async function matchesCopy(file:Blob, bytes:number, read:(range:string)=>Promise<Response>) {
  if (!bytes || file.size!==bytes) return false
  const length = Math.min(16384,bytes)
  for (const start of new Set([0,bytes-length])) {
    const response = await read('bytes='+start+'-'+(start+length-1))
    if (response.status!==206) {
      await response.body?.cancel()
      return false
    }
    const sample = new Uint8Array(await response.arrayBuffer())
    const local = new Uint8Array(await file.slice(start,start+length).arrayBuffer())
    if (sample.length!==length || !sample.every((b,i)=>b===local[i])) return false
  }
  return true
}

export function bufferedAhead(ranges:TimeRanges,position:number) {
  for (let i=0;i<ranges.length;i++) {
    if (ranges.start(i)<=position && ranges.end(i)>position) return ranges.end(i)-position
  }
  return 0
}

export function bufferSegments(ranges:TimeRanges,duration:number,nativePosition?:number) {
  const segments:{left:number,width:number}[]=[]
  if (!Number.isFinite(duration) || duration<=0) return segments
  // Native MP4 may report a second, byte-interpolated range far from the decoded frames.
  if (nativePosition!==undefined) {
    const ahead=Math.min(bufferedAhead(ranges,nativePosition),duration-nativePosition)
    if (ahead>0) segments.push({left:100*nativePosition/duration,width:100*ahead/duration})
    return segments
  }
  for (let i=0;i<ranges.length;i++) {
    const start=Math.max(0,ranges.start(i))
    const end=Math.min(duration,ranges.end(i))
    if (end>start) segments.push({left:100*start/duration,width:100*(end-start)/duration})
  }
  return segments
}

export function readyToStart(ahead:number,remaining:number,local:boolean,seeking:boolean,nativeReadyState?:number) {
  return !seeking && (local || nativeReadyState===4 || ahead>=Math.min(5,remaining)-0.05)
}

export function adjustMp4Rate(el:HTMLVideoElement,target:number) {
  let rate = 1
  if (!el.paused && !el.seeking && Math.abs(target-el.currentTime)>1 && bufferedAhead(el.buffered,el.currentTime)>=5) {
    rate = target>el.currentTime ? 1.03 : 0.97
  }
  if (el.playbackRate!==rate) el.playbackRate=rate
}

export function htmlPlayer(el: HTMLVideoElement): VideoPlayer {
  return {
    play: () => el.play(), pause: () => el.pause(),
    seek: seconds => { el.currentTime = seconds },
    getCurrentTime: () => el.currentTime, getDuration: () => el.duration,
    isPlaying: () => !el.paused, isReady: () => Number.isFinite(el.duration)
  }
}

const corrections = new WeakMap<VideoPlayer, {direction:number, until:number}>()
const applied = new WeakMap<VideoPlayer,number>()

export function markApplied(player:VideoPlayer, state:Playback) {
  applied.set(player,state.revision)
}

export async function syncPlayer(player: VideoPlayer, state: Playback, now: number, explicit: boolean | 'retry' = false) {
  if (!player.isReady()) {
    corrections.delete(player)
    applied.delete(player)
    return
  }
  // A new room command takes precedence over delayed iframe events.
  const fresh = applied.get(player) !== state.revision
  markApplied(player,state)
  const pause = !state.playing || positionAt(state, now) >= player.getDuration()
  if (pause && (player.isPlaying() || (fresh && state.action === 'pause'))) player.pause()
  const target = Math.min(positionAt(state, now), player.getDuration())
  const delta = target - player.getCurrentTime()
  const last = corrections.get(player) ?? {direction:0, until:0}
  const direction = Math.abs(delta) > 1 && now >= last.until ? Math.sign(delta) : 0
  if (explicit || !state.playing || (direction && direction === last.direction)) {
    const tolerance = explicit === true ? 0.01 : state.playing ? 1 : 0.25
    if (Math.abs(delta) > tolerance) player.seek(target)
    corrections.set(player, {direction:0, until:now + 5000})
  } else {
    corrections.set(player, {...last, direction})
  }
  if (!pause && (!player.isPlaying() || (fresh && state.action === 'play'))) await player.play()
}
