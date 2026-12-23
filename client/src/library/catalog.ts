import type { Movie } from '../../../shared/playback.ts'
import { GiB } from '../../../shared/storage.ts'

export function featuredMovie(recent:Movie[],active:Movie|undefined) {
  return active ?? recent.find(m=>!m.pending && (m.progress?.position ?? 0)>0)
    ?? recent.find(m=>!m.pending && (!m.rutube || m.saved))
}

export function removalSummary(count:number,bytes:number) {
  const large=bytes>=GiB
  const size=(bytes/(large?GiB:GiB/1024)).toLocaleString('ru',{maximumFractionDigits:large?1:0})
  const estimate=bytes>0 && bytes<GiB/1024 ? '< 1 МиБ' : `≈ ${size} ${large?'ГиБ':'МиБ'}`
  return count>1 ? `${count} видео · ${estimate}` : estimate
}

export type Episode={season:number,number:number,movie:Movie}
export type Card={title:string,movie:Movie,episodes:Episode[]}

export function catalog(movies:Movie[]) {
  const cards:Card[]=[]
  const shows=new Map<string,Card>()
  for (const movie of movies) {
    const match=!movie.rutube && movie.title.match(/^(.+?)[ ._-]+s(\d{1,3})e(\d{1,4})(?=$|[ ._-])/i)
    if (!match) {
      cards.push({movie,title:movie.title,episodes:[]})
      continue
    }
    const title=match[1].replace(/[._ ]+/g,' ').trim()
    const key=title.toLowerCase()
    let card=shows.get(key)
    if (!card) {
      card={title,movie,episodes:[]}
      shows.set(key,card)
      cards.push(card)
    }
    if (card.movie.pending && !movie.pending) card.movie=movie
    card.episodes.push({season:Number(match[2]),number:Number(match[3]),movie})
  }
  for (const card of shows.values()) {
    const ready=new Set(card.episodes.filter(e=>!e.movie.pending).map(e=>e.season+':'+e.number))
    card.episodes=card.episodes.filter(e=>!e.movie.pending || !ready.has(e.season+':'+e.number))
    card.episodes.sort((a,b)=>a.season-b.season || a.number-b.number)
  }
  return cards
}
