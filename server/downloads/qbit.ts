import { DownloadError, type Api } from './downloads.ts'

export function qbit(): Api | undefined {
  const {QBIT_URL:url,QBIT_USER:username,QBIT_PASSWORD:password}=process.env
  if (!url) return
  const base=new URL(url)
  if (!['http:','https:'].includes(base.protocol)) throw Error('QBIT_URL')
  const root=base.origin+'/api/v2/'
  let cookie='',modern=false
  async function request(path:string, params?:Record<string,string>) {
    return fetch(root+path,{
      method:params?'POST':'GET',body:params?new URLSearchParams(params):undefined,
      headers:{cookie,referer:base.origin+'/'},redirect:'error',signal:AbortSignal.timeout(8000)
    })
  }
  let ready=false
  return async(method,params)=>{
    if (!ready) {
      if (username && password) {
        const login=await request('auth/login',{username,password})
        cookie=login.headers.get('set-cookie')?.split(';')[0] ?? ''
        if (!cookie || !login.ok) throw new DownloadError('Проверьте доступ к qBittorrent')
      }
      const version=await request('app/version')
      const [major,minor]=(await version.text()).trim().replace(/^v/,'').split('.').map(Number)
      if (!version.ok || !(major===5 || (major===4 && minor>=6))) throw new DownloadError('Проверьте доступ и версию qBittorrent (4.6 или 5.x)')
      modern=major===5
      ready=true
    }
    const read=method==='info'||method==='files'
    const name=modern?method:method==='stop'?'pause':method==='start'?'resume':method
    const path='torrents/'+name
    const res=read ? await request(path+'?'+new URLSearchParams(params)) : await request(path,params)
    if (res.status===403 || res.status===401) ready=false
    if (!res.ok) throw new DownloadError('qBittorrent отклонил запрос')
    if (read) return res.json()
    if ((await res.text()).trim()==='Fails.') throw new DownloadError('qBittorrent отклонил ссылку')
  }
}
