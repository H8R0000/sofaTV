export type Ambience = {
  lamp:boolean
  garland:'warm'|'ice'|'violet'
  weather:'clear'|'rain'|'snow'
}
export type RoomItem='lamp'|'garland'|'window'
export const initialAmbience:Ambience={lamp:true,garland:'warm',weather:'clear'}

export function changeAmbience(state:Ambience,item:unknown):Ambience {
  switch(item) {
    case 'lamp': return {...state,lamp:!state.lamp}
    case 'garland': return {...state,garland:state.garland==='warm'?'ice':state.garland==='ice'?'violet':'warm'}
    case 'window': return {...state,weather:state.weather==='clear'?'rain':state.weather==='rain'?'snow':'clear'}
    default: return state
  }
}
