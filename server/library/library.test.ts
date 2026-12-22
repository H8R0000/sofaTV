import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLibrary } from './library.ts'
import { Room } from '../room/rooms.ts'

test('refresh keeps playback and queued jobs until their files disappear', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'sofatv-library-'))
  t.after(() => rm(folder, {recursive:true, force:true}))
  const video = join(folder, 'Episode.mp4')
  await writeFile(video, 'mp4')
  await writeFile(join(folder, 'Next.mkv'), 'mkv')
  const room = new Room('main', 'Main')
  const library = openLibrary(folder, new Map([[room.id, room]]))
  const id = library.movies.find(movie => !movie.pending)!.id
  const job = library.imports.get('Next.mkv')!
  job.stage = 'Checking'
  library.select(room, id)
  library.refresh()
  assert.equal(room.current, id)
  assert.equal(library.files.get(id), 'Episode.mp4')
  assert.equal(library.movies.find(movie => movie.pending), job)
  await rm(video)
  library.refresh()
  assert.equal(room.current, null)
  assert.equal(library.files.size, 0)
  assert.deepEqual(library.movies, [job])
})
