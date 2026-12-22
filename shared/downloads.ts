export type EpisodeFile = {index:number,name:string,size:number}
export type Download = {
  id:string
  phase:'metadata'|'select'|'running'|'paused'|'publishing'|'canceling'
  title:string
  files:EpisodeFile[]
  progress:number
}
export type DownloadState = {enabled:boolean,demo?:boolean,job:Download|null,error?:string,free:number}

export function estimate(files:EpisodeFile[]) {
  return files.reduce((total,f)=>total+f.size*(/\.mkv$/i.test(f.name)?3:1),0)
}
