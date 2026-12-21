import { markApplied, type VideoPlayer } from './player.ts'
import type { Command, Playback } from './playback.ts'

type Message = {type:string, data:Record<string,unknown>}

export function rutubePlayer(post: (message:Message) => void) {
  let ready = false
  let ad = false
  let playing = false
  let time = 0
  let duration = Infinity
  let local: Command | undefined
  const player: VideoPlayer = {
    play: async () => post({type:'player:play', data:{}}),
    pause: () => post({type:'player:pause',data:{}}),
    seek: seconds => post({type:'player:setCurrentTime',data:{time:seconds}}),
    getCurrentTime: () => time,
    getDuration: () => duration,
    isPlaying: () => playing,
    isReady: () => ready && !ad
  }
  return {
    ...player,
    control(command:Command, send:(command:Command)=>void) {
      if (!player.isReady()) return
      local = command
      if (command.type === 'seek') player.seek(command.position)
      else if (command.type === 'pause') player.pause()
      else void player.play()
      send(command)
    },
    takeLocalCommand(state:Playback) {
      const command = local
      local = undefined
      const matches = command !== undefined && command.type === state.action &&
        (command.type !== 'seek' || state.position === command.position)
      if (matches) markApplied(this,state)
      return matches
    },
    inAd: () => ad,
    update(type:string, data:Message['data']): boolean | undefined {
      if (type === 'player:ready') ready = true
      if (type === 'player:error') ready = false
      if (type === 'player:adStart' || (type === 'player:rollState' && data.state === 'play')) ad = true
      if (type === 'player:adEnd' || (type === 'player:rollState' && data.state === 'complete')) ad = false
      if (ad) return
      if (type === 'player:changeState') {
        const status = data.state ?? data.status
        if (status === 'playing' || status === 'pause' || status === 'paused') {
          playing = status === 'playing'
          if (local?.type === (playing ? 'play' : 'pause')) return
          return playing
        }
        if (status === 'stopped' || status === 'completed') playing = false
      }
      if (type === 'player:currentTime' && typeof data.time === 'number' && Number.isFinite(data.time) && data.time >= 0) {
        time = data.time
        if (Number(data.duration) > 0) ready = true
      }
      if (['player:currentTime','player:durationChange','player:playOptionsLoaded','player:playOptionLoaded'].includes(type)) {
        const value = Number(data.duration)
        if (Number.isFinite(value) && value > 0) duration = value
      }
    }
  }
}
