import { existsSync, linkSync, mkdirSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createApp } from './app.ts'
import { demoApi } from './downloads/demo.ts'
import { openRooms } from './room/rooms.ts'

// Separate room state and history. Only the original video bytes are shared.
const media=resolve(import.meta.dirname,'../media')
const folder=resolve(media,'.preview')
mkdirSync(folder,{recursive:true})
const source=readdirSync(media,{withFileTypes:true}).find(f=>f.isFile() && /\.mp4$/i.test(f.name))
if (source) {
  for (const title of ['Орбита - S01E01','Орбита - S01E02','Орбита - S02E01','Пробный фильм']) {
    const file=resolve(folder,title+'.mp4')
    if (!existsSync(file)) linkSync(resolve(media,source.name),file)
  }
}
const {rooms,create}=openRooms(folder)
if (rooms.size===1) create('Кинозал')
const app=createApp(folder,undefined,undefined,{api:demoApi(resolve(media,'.samples/demo.mkv')),demo:true})
console.log('sofaTV · Проверка',await app.listen({host:'127.0.0.1',port:3213}))
