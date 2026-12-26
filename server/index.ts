import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createApp } from './app.ts'
import { qbit } from './downloads/qbit.ts'
import { randomBytes } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { listenForUpdates } from './deploy/control.ts'

const folder = process.env.SOFATV_MEDIA || resolve(import.meta.dirname, '../media')
mkdirSync(folder, {recursive: true})
const dev = process.argv.includes('--dev')
const lan = process.argv.includes('--lan')
const serve = process.argv.includes('--tailscale')
const dns = process.argv[3]?.toLowerCase()
if (serve && (lan || dev || !dns || !/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(dns))) {
  throw new Error('Укажите имя из Tailscale Serve, например sofa.example.ts.net')
}
const host = lan ? process.argv[3] : '127.0.0.1'
const port = serve ? 3212 : dev ? 3211 : 3210
if (lan && (!Object.values(networkInterfaces()).flat().some(a=>a?.address===host && a.family==='IPv4') ||
    !/^(192\.168|10\.\d+|172\.(1[6-9]|2\d|3[01]))\./.test(host))) {
  throw new Error('Укажите IPv4 домашнего адаптера после npm.cmd run lan --')
}
const token = lan ? randomBytes(16).toString('base64url') : ''
const app = createApp(folder,serve ? {host:dns,https:true} : lan ? {host:host+':'+port,token} : undefined, undefined, {api:qbit()})
if (dev) {
  app.addHook('onResponse', async (request, reply) => {
    console.log(request.method, request.routeOptions.url, reply.statusCode, Math.round(reply.elapsedTime), 'мс')
  })
  app.addHook('onError', async (_, __, error) => console.error(error.message))
}
const address = await app.listen({host, port})
if (process.env.SOFATV_HOME) listenForUpdates(process.env.SOFATV_HOME,app.prepareUpdate)
const base = serve ? 'https://'+dns : address
console.log('SofaTV', token ? base+'/join/'+token : base)
