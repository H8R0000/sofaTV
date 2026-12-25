import type { Movie } from '../../../shared/playback.ts'

export function queueSummary(jobs:Pick<Movie,'problem'|'conversion'>[]) {
  const active=jobs.find(job=>job.conversion)?.conversion
  if (!active) return
  const {completed,average,remaining}=active
  const total=completed+jobs.filter(job=>!job.problem).length
  const waiting=total-completed-1
  return {
    completed,total,percent:Math.floor((completed*100+active.percent)/total),
    remaining:remaining===undefined || average===undefined ? undefined : remaining+waiting*average
  }
}

export function timeLeft(seconds:number) {
  if (seconds<60) return 'меньше минуты'
  const minutes=Math.round(seconds/60)
  const hours=Math.floor(minutes/60)
  return '≈ '+[hours && hours+' ч',minutes%60 && minutes%60+' мин'].filter(Boolean).join(' ')
}
