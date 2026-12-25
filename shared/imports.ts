import type { Movie } from './playback.ts'

const natural=new Intl.Collator('ru',{numeric:true,sensitivity:'base'})
function rank(movie:Movie) {
  return movie.problem?3:movie.stage?0:movie.priority?1:2
}

export function compareImports(a:Movie,b:Movie) {
  return rank(a)-rank(b) || natural.compare(a.title,b.title)
}

export function prioritize(jobs:Movie[],id:string) {
  const next=jobs.find(job=>job.id===id && job.pending && !job.stage && !job.problem)
  if (!next) return
  for (const job of jobs) job.priority=job===next || undefined
}
