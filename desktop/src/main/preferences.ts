import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

export function shouldHide(enabled:boolean,hasTray:boolean,quitting:boolean) {
  return enabled && hasTray && !quitting
}

export function preferences(file:string,register:(enabled:boolean)=>void) {
  let state={login:true,tray:true}
  function save(login:boolean,tray:boolean) {
    const next={login,tray}
    writeFileSync(file+'.tmp',JSON.stringify(next))
    const change=!existsSync(file) || login!==state.login
    if (change) register(login)
    try {
      renameSync(file+'.tmp',file)
    } catch (error) {
      if (change) register(state.login)
      throw error
    }
    state=next
  }
  if (!existsSync(file)) save(true,true)
  else {
    try {
      const data=JSON.parse(readFileSync(file,'utf8'))
      state={login:data.login===true,tray:data.tray===true}
    } catch {
      state={login:false,tray:true}
    }
  }
  return {get:()=>state,save}
}

export type Preferences=ReturnType<typeof preferences>
