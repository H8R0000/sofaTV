import test from 'node:test'
import assert from 'node:assert/strict'
import { rutubeId } from './sources.ts'

const id = 'a'.repeat(32)
test('only public RUTUBE URLs, canonical ID without tracking',()=>{
  for (const path of ['video','play/embed','shorts'])
    assert.equal(rutubeId('https://rutube.ru/'+path+'/'+id+'/?r=abc'),id)
  for(const host of ['rutube.ru.example.com','youtube.com','rutube.ru@evil.ru','rutube.ru:1234'])
    assert.equal(rutubeId('https://'+host+'/video/'+id),null)
  for(const link of ['oops','https://rutube.ru/video/bad','javascript:alert(1)'])
    assert.equal(rutubeId(link),null)
})
