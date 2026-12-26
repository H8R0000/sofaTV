import { createServer } from 'node:net'
import { readFileSync, rmSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

export function listenForUpdates(home:string,prepare:()=>boolean) {
  const socket=join(home,'control.sock')
  const release=JSON.parse(readFileSync(resolve(import.meta.dirname,'../../release.json'),'utf8'))
  rmSync(socket,{force:true})
  // Only the owner of the private deployment directory can reach this socket.
  const server=createServer(client=>{
    client.setTimeout(3000,()=>client.destroy())
    client.on('error',()=>client.destroy())
    let command=''
    client.on('data',data=>{
      command+=data
      if (command.length>16) return client.destroy()
      if (!command.endsWith('\n')) return
      try {
        const root=join(home,'current')
        const web=JSON.parse(readFileSync(join(root,'release.json'),'utf8')).tag
        const ready=existsSync(join(root,'client/dist/index.html')) &&
          (command==='status\n' || (command==='prepare\n' && prepare()))
        client.end(JSON.stringify({server:release.tag,backend:release.backend,web,ready}))
      } catch {client.destroy()}
    })
  })
  server.listen(socket)
}
