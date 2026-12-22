import test from 'node:test'
import assert from 'node:assert/strict'
import { masterPlaylist } from './stream.ts'

test('one video rendition shares independent audio tracks with a single default',()=>{
  const playlist=masterPlaylist(['LF','Jap','bad"\n#EXT-X-ENDLIST'],Buffer.from('6176634301640029','hex'))
  assert.match(playlist,/avc1\.640029,mp4a\.40\.2/)
  assert.equal(playlist.match(/DEFAULT=YES/g)?.length,1)
  assert.match(playlist,/NAME="LF".*DEFAULT=YES.*URI="a0.m3u8"/)
  assert.match(playlist,/NAME="Jap".*DEFAULT=NO.*URI="a1.m3u8"/)
  assert.doesNotMatch(playlist,/\n#EXT-X-ENDLIST/)
  assert.match(playlist,/AUDIO="audio"\nv.m3u8/)
})
