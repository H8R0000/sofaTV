export async function rutubeInfo(id:string):Promise<{title:string,poster?:string} | null> {
  if (!/^[a-f0-9]{32}$/.test(id)) return null
  try {
    const response = await fetch('https://rutube.ru/api/video/'+id+'/?format=json',{
      signal:AbortSignal.timeout(6000), redirect:'error'
    })
    if (!response.ok) return null
    const data = await response.json()
    if (typeof data.title !== 'string' || !data.title.trim()) return null
    const url = data.thumbnail_url
    const poster = typeof url === 'string' && /^https:\/\/(?:[a-z0-9-]+\.)*(?:rtbcdn|rutube)\.ru\//i.test(url)
      ? url : undefined
    return {title:data.title.trim().slice(0,200),poster}
  } catch {
    return null
  }
}
