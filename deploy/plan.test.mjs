import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plan } from './plan.mjs'

const versions=['v0.9.9','v0.11.3']
test('manual release requires a newer stable version and notes',()=>{
  for (const version of ['0.11.3','0.9.10','0.12.0-beta','v0.12.0','00.12.0','0.12.0\nfoo']) {
    assert.throws(()=>plan(version,'Notes',versions,[]))
  }
  assert.throws(()=>plan('0.12.0','  ',versions,[]))
  assert.equal(plan('0.12.0','Notes',versions,['client/src/app/App.tsx']),false)
  for (const path of ['desktop/src/main/index.ts','desktop/package-lock.json','client/src/app/lake.ts','client/src/app/palette.css','client/public/fonts/plex400.ttf','client/public/snow-owl.svg']) {
    assert.equal(plan('0.12.0','Notes',versions,[path]),true)
  }
})
