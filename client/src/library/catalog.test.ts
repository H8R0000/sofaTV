import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, removalSummary, featuredMovie } from './catalog.ts'

test('feature prioritizes the room, then resume, then available movies',()=>{
  const first={id:'a',title:'A'}
  const paused={id:'b',title:'B',progress:{position:15,watchedAt:1}}
  const pending={id:'c',title:'C',pending:true}
  const recent=[pending,first,paused]
  assert.equal(featuredMovie(recent,first),first)
  assert.equal(featuredMovie(recent,undefined),paused)
  assert.equal(featuredMovie([pending,first],undefined),first)
  assert.equal(featuredMovie([pending],undefined),undefined)
})

test('removal shows a rounded estimate and counts only multiple videos',()=>{
  assert.equal(removalSummary(1,323.48*1024**2),'≈ 323 МиБ')
  assert.equal(removalSummary(1,120000),'< 1 МиБ')
  assert.equal(removalSummary(3,1.52*1024**3),'3 видео · ≈ 1,5 ГиБ')
})

test('series group across releases, keep variants and sort episodes numerically',()=>{
  const cards=catalog([
    {id:'a',title:'Ночь - S02E01 - LF'},
    {id:'b',title:'Ночь.S01E10.1080p'},
    {id:'c',title:'Ночь S1E2'},
    {id:'d',title:'Ночь S1E2',pending:true},
    {id:'e',title:'Ночь S2E2',pending:true},
    {id:'f',title:'Ночь'},
    {id:'g',title:'Ночь S1E2',rutube:'x'}
  ])
  assert.equal(cards.length,3)
  assert.equal(cards[0].title,'Ночь')
  assert.deepEqual(cards[0].episodes.map(x=>[x.season,x.number,x.movie.id]),[[1,2,'c'],[1,10,'b'],[2,1,'a'],[2,2,'e']])
})
