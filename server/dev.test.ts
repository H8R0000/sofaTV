import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveConfig } from 'vite'

test('dev keeps video and room on the same origin through a loopback proxy', async () => {
  const { server } = await resolveConfig({root:'client'}, 'serve')
  assert.equal(server.host, '127.0.0.1')
  assert.equal(server.strictPort, true)
  for (const route of ['/room', '/video']) {
    const proxy = server.proxy?.[route]
    assert.ok(proxy && typeof proxy === 'object')
    assert.equal(proxy.target, 'http://127.0.0.1:3211')
    assert.ok(!proxy.changeOrigin)
    if (route === '/room') assert.equal(proxy.ws, true)
  }
})
