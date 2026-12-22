import type { FastifyInstance } from 'fastify'

export type Access = {host:string,token:string,https?:false} | {host:string,https:true}

export function registerAccess(app: FastifyInstance, access?: Access) {
  app.addHook('onRequest', async (request, reply) => {
    const { host, origin } = request.headers
    const allowed = access ? host === access.host : /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host ?? '')
    const expectedOrigin = (access?.https ? 'https://' : 'http://') + host
    if (!allowed || (origin && origin !== expectedOrigin)) return reply.code(403).send()
    if (!access) return
    reply.header('Cache-Control','no-store')
    if (access.https) {
      // Serve strips client-supplied identity headers. Keep this listener on loopback.
      const login = request.headers['tailscale-user-login']
      if (typeof login !== 'string' || !login.trim()) {
        return reply.code(403).type('text/plain; charset=utf-8').send('Войдите в Tailscale')
      }
      if (request.method === 'GET' && request.url.startsWith('/join/')) {
        return reply.header('Referrer-Policy','no-referrer').redirect('/')
      }
      return
    }
    if (request.method === 'GET' && request.url === '/join/' + access.token) {
      return reply.header('Referrer-Policy','no-referrer')
        .header('Set-Cookie','sofaTV=' + access.token + '; Path=/; HttpOnly; SameSite=Strict')
        .redirect('/')
    }
    if (!request.headers.cookie?.split(/;\s*/).includes('sofaTV='+access.token)) {
      return reply.code(403).type('text/plain; charset=utf-8').send('Откройте ссылку из терминала sofaTV')
    }
  })
}
