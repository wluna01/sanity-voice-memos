// Run with `npm test` in the top folder. All names here are made up.
import assert from 'node:assert/strict'
import {test} from 'vitest'
import {convert} from './convert.mjs'

const categories = [
  {_id: 'category-movie', _type: 'category', madeBy: 'director'},
  {_id: 'category-videogame', _type: 'category', madeBy: 'developer'},
  {_id: 'category-restaurant', _type: 'category'},
]
const at = {_createdAt: '2020-06-02T04:00:00Z', _updatedAt: '2020-06-02T04:00:00Z'}
const link = (_ref) => ({_type: 'reference', _ref})
const film = {_id: 'film', _type: 'media', title: 'A Film', type: 'movie', ...at}
const run = (documents, cleanup) => {
  const {documents: converted, ...rest} = convert(documents, categories, cleanup)
  return {...rest, byId: Object.fromEntries(converted.map((document) => [document._id, document]))}
}

test('a session becomes an entry on the day it started, in local time', () => {
  const {byId} = run([
    film,
    {
      _id: 's',
      _type: 'session',
      // 00:30 on June 2 in Los Angeles, after two hours.
      startedAt: '2020-06-02T07:30:00Z',
      minutes: 120,
      notes: 'Loved it.\n\nSo long.',
      media: link('film'),
      photos: [{_key: 'p', _sanityAsset: 'image@file://./images/a.png'}],
      ...at,
    },
  ])
  assert.equal(byId.s.date, '2020-06-01')
  assert.equal(byId.s.media._ref, 'film')
  // The studio shows the activity's name instead.
  assert.equal('title' in byId.s, false)
  // `npm run reset` recognizes imported documents by this.
  assert.equal(byId.s._createdAt, at._createdAt)
  assert.equal(byId.s.minutes, 120)
  assert.deepEqual(
    byId.s.thoughts.map(({children}) => children[0].text),
    ['Loved it.', 'So long.'],
  )
  assert.equal('photos' in byId.s, false)
})

test('notes with no activity become a draft transcript, and empty sessions are left out', () => {
  const {byId, counts} = run([
    {_id: 'journal', _type: 'session', startedAt: '2020-06-02T20:00:00Z', notes: 'A day.', ...at},
    {_id: 'empty', _type: 'session', minutes: 5, ...at},
  ])
  assert.deepEqual(Object.keys(byId), ['drafts.journal'])
  assert.equal(byId['drafts.journal']._type, 'transcript')
  assert.equal(byId['drafts.journal'].text, 'A day.')
  assert.equal(counts.emptySessions, 1)
})

test('January 1 is read as a year only', () => {
  const {byId} = run([
    {...film, release_date: '1999-01-01'},
    {...film, _id: 'other', release_date: '1999-03-04'},
  ])
  assert.deepEqual([byId.film.year, byId.film.month], [1999, undefined])
  assert.deepEqual([byId.other.year, byId.other.month, byId.other.day], [1999, 3, 4])
})

test('creators are people or groups, can be split, and keep a role', () => {
  const {byId} = run(
    [
      {_id: 'studio', _type: 'creator', name: 'Example Games', type: 'studio', ...at},
      {_id: 'duo', _type: 'creator', name: 'Ann Lee & Bo Ray', type: 'director', ...at},
      {
        _id: 'game',
        _type: 'media',
        title: 'A Game',
        type: 'videogame',
        creator: link('studio'),
        ...at,
      },
      {...film, creator: link('duo'), cover: {_sanityAsset: 'image@file://./images/a.png'}},
    ],
    {
      creators: {
        duo: [
          {kind: 'person', firstName: 'Ann'},
          {kind: 'person', firstName: 'Bo'},
        ],
      },
    },
  )
  assert.equal(byId.studio.name, 'Example Games')
  assert.equal(byId.game.credits[0].role, 'developer')
  assert.deepEqual(
    byId.film.credits.map(({creator}) => creator._ref),
    ['duo', 'duo-2'],
  )
  assert.equal(byId.film.credits[1].role, 'director')
  assert.equal(byId.film.cover._sanityAsset, 'image@file://./images/a.png')
})

test('a merged duplicate passes on its details and its links', () => {
  const {byId} = run(
    [
      film,
      {...film, _id: 'copy', release_date: '1999-03-04'},
      {_id: 's', _type: 'session', startedAt: '2020-06-02T20:00:00Z', media: link('copy'), ...at},
    ],
    {merge: {copy: 'film'}},
  )
  assert.equal(byId.copy, undefined)
  assert.equal(byId.film.year, 1999)
  assert.equal(byId.s.media._ref, 'film')
})

test('drafts are counted, and converted only when asked for', () => {
  const documents = [
    {...film, release_date: '1999-03-04'},
    {...film, _id: 'drafts.film', title: 'A Better Title', release_date: undefined},
    {...film, _id: 'drafts.new', title: 'A New Film'},
    {...film, _id: 'drafts.empty', title: undefined},
  ]
  const {byId, drafts} = run(documents)
  assert.deepEqual(Object.keys(byId), ['film'])
  assert.deepEqual(drafts, {unpublished: 2, edits: 1})

  const {byId: withDrafts} = run(documents, {includeDrafts: true})
  assert.deepEqual(Object.keys(withDrafts), ['film', 'new'])
  assert.equal(withDrafts.film.title, 'A Better Title')
  assert.equal(withDrafts.film.year, 1999)
})

test('it stops when an activity has no category or a link is broken', () => {
  assert.throws(() => run([{...film, type: undefined}]), /no category/)
  assert.throws(() => run([{...film, location: link('gone')}]), /missing or the wrong type/)
})

test('people are merged', () => {
  const person = (_id) => ({_id, _type: 'person', name: 'Ann Lee', ...at})
  const session = {_id: 's', _type: 'session', media: link('film'), ...at}
  const {byId} = run(
    [film, person('ann'), person('ann2'), {...session, people: [{_key: 'a', ...link('ann2')}]}],
    {merge: {ann2: 'ann'}},
  )
  assert.deepEqual(Object.keys(byId).sort(), ['ann', 'film', 's'])
  assert.deepEqual(
    byId.s.people.map(({_ref}) => _ref),
    ['ann'],
  )
})

test('every trace of someone can be left out', () => {
  const session = {_type: 'session', media: link('film'), minutes: 5, ...at}
  const {byId, redacted} = run(
    [
      {...film, description: 'Bo liked it'},
      {...film, _id: 'party', title: "Bo's party"},
      {...film, _id: 'other', title: 'Bo Diddley'},
      {_id: 'person-bo', _type: 'person', name: 'Bo Ray', ...at},
      {_id: 'ann', _type: 'person', name: 'Ann Lee', ...at},
      {...session, _id: 'atParty', media: link('party')},
      {...session, _id: 'linked', notes: 'Fun.', people: [link('person-bo'), link('ann')]},
      {...session, _id: 'mentioned', notes: 'With bo.'},
      {...session, _id: 'unrelated', notes: 'About Bo Diddley.', people: [link('ann')]},
      {...session, _id: 'journal', media: undefined, notes: 'Saw Bo.'},
    ],
    {redact: {people: ['person-bo'], mention: '\\bbo\\b', allow: 'bo diddley'}},
  )
  assert.deepEqual(Object.keys(byId).sort(), [
    'ann',
    'film',
    'linked',
    'mentioned',
    'other',
    'unrelated',
  ])
  assert.equal(byId.film.description, undefined)
  for (const id of ['linked', 'mentioned']) {
    assert.deepEqual(
      [byId[id].minutes, byId[id].thoughts, byId[id].people],
      [5, undefined, undefined],
    )
  }
  assert.equal(byId.unrelated.people.length, 1)
  assert.equal(redacted.stripped, 2)
})
