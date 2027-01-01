import {afterEach, describe, expect, test, vi} from 'vitest'
import type {SanityClient} from '@sanity/client'
import {findBook, findShow, personCredit} from './catalogs'
import {onlyMissing, readDetails, wanted} from './details'
import {baseId} from './documents'
import {MOST_BYTES, findCover} from './covers'
import {fillDetails} from './lookup'
import {describeAreas} from './places'
import {processTranscript} from './process'
import {withPublished} from './publish'
import type {Doc, KnownCategory} from './types'

const categories: KnownCategory[] = [
  {_id: 'film', name: 'Film', sittings: 'one', madeBy: 'director'},
  {_id: 'book', name: 'Book', sittings: 'several', madeBy: 'author'},
  {_id: 'museum', name: 'Museum', sittings: 'one'},
  {_id: 'gym', name: 'Gym', sittings: 'several'},
]
const media = (category: string, fields: object = {}): Doc => ({
  _id: 'drafts.m1',
  _type: 'media',
  title: 'Emma',
  category: {_type: 'reference', _ref: category},
  ...fields,
})
const known = {categories, creators: [], locations: []}
const austen = {kind: 'person', firstName: 'Jane', lastName: 'Austen', role: 'author'}
const emma = {
  n: 1,
  identified: true,
  released: {year: 1815, month: 12, day: 23},
  credits: [austen],
  typicalMinutes: 960,
}
const read = (doc: Doc, item: object, more: object = {}) => {
  const found = readDetails({items: [item]}, [{doc, clues: []}], {...known, ...more}, 'AI')
  return {values: found.values.get(doc._id), created: found.created}
}

afterEach(() => vi.unstubAllGlobals())

test('only the details that suit the category and are still empty are asked for', () => {
  expect(wanted(media('film'), categories)).toEqual(['released', 'credits', 'runtimeMinutes'])
  expect(wanted(media('book', {year: 1815}), categories)).toEqual(['released', 'credits', 'typicalMinutes'])
  expect(wanted(media('museum'), categories)).toEqual(['place'])
  expect(wanted({_id: 'l', _type: 'location', place: 'Home', kind: 'home'}, categories)).toEqual([])
})

test('the whole release date and a new creator come in together', () => {
  const {values, created} = read(media('book'), emma)
  expect(values).toMatchObject({year: 1815, month: 12, day: 23, typicalMinutes: 960})
  expect(created).toMatchObject([{_type: 'creator', kind: 'person', firstName: 'Jane', lastName: 'Austen'}])
  expect(values!.credits).toMatchObject([
    {_type: 'credit', role: 'author', creator: {_weak: true, _strengthenOnPublish: {type: 'creator'}}},
  ])
})

test('a creator who already exists is reused, with or without accents', () => {
  const creators = [{_id: 'c1', kind: 'person', firstName: 'Zoë', lastName: 'Example'}]
  const credits = [{kind: 'person', firstName: 'Zoe', lastName: 'Example'}]
  const {values, created} = read(media('book'), {...emma, credits}, {creators})
  expect(created).toEqual([])
  expect(values!.credits).toMatchObject([{creator: {_ref: 'c1'}, role: 'author'}])
})

test('what is already there is kept, and dates are never mixed', () => {
  expect(read(media('book', {typicalMinutes: 500}), emma).values).not.toHaveProperty('typicalMinutes')
  const other = read(media('book', {year: 1816}), emma).values
  expect(other).not.toHaveProperty('month')
  expect(onlyMissing(media('book', {year: 1816}), {year: 1815, month: 12, day: 23})).toEqual({})
})

test('impossible or uncertain answers are dropped', () => {
  expect(read(media('book'), {...emma, identified: false}).values).toBeUndefined()
  const odd = read(media('book'), {...emma, released: {year: 2023, month: 2, day: 30}, credits: 'x', typicalMinutes: -5})
  expect(odd.values).toEqual({year: 2023, month: 2})
})

test('a place gets its position, but never a home', () => {
  const place = {name: 'Test Museum', kind: 'museum', city: 'Springfield', country: 'Exampleland', lat: 10, lng: 20}
  const {values, created} = read(media('museum'), {n: 1, identified: true, place})
  expect(created).toMatchObject([
    {_type: 'location', place: 'Springfield', kind: 'city', country: 'Exampleland'},
    {_type: 'location', place: 'Test Museum', coordinates: {lat: 10, lng: 20}},
  ])
  const [city, museum] = created
  expect(museum.within).toMatchObject({_ref: baseId(city._id), _weak: true})
  expect(museum).not.toHaveProperty('country')
  expect(values!.location).toMatchObject({_ref: baseId(museum._id)})
  const home: Doc = {_id: 'drafts.l1', _type: 'location', place: 'At Sam’s'}
  expect(read(home, {n: 1, identified: true, place: {...place, kind: 'home'}}).values).toEqual({kind: 'home'})
  const elsewhere = [{_id: 'other', place: 'Test Museum', city: 'Shelbyville'}]
  expect(read(media('museum'), {n: 1, identified: true, place}, {locations: elsewhere}).created).toHaveLength(2)
})

describe('where a place is', () => {
  const springfield = {_id: 'city1', place: 'Springfield', kind: 'city', country: 'Exampleland'}
  const oldTown = {_id: 'hood1', place: 'Old Town', kind: 'neighborhood', within: 'city1'}
  const hall: Doc = {_id: 'drafts.l1', _type: 'location', place: 'Test Hall'}
  const at = {name: 'Test Hall', kind: 'venue', neighborhood: 'Old Town', city: 'Springfield', country: 'Exampleland'}
  const where = (locations: object[], place: object = {}, doc = hall) => {
    const {values, created} = read(doc, {n: 1, identified: true, place: {...at, ...place}}, {locations})
    return {within: (values?.within as {_ref: string} | undefined)?._ref, values, created}
  }

  test('a known neighborhood or city is linked, and nothing is added', () => {
    expect(where([springfield, oldTown])).toMatchObject({within: 'hood1', created: []})
    expect(where([springfield], {neighborhood: null})).toMatchObject({within: 'city1', created: []})
    expect(where([springfield, oldTown]).values).not.toHaveProperty('country')
  })

  test('a missing neighborhood and city are added, one inside the other', () => {
    const {within, created} = where([])
    expect(created).toMatchObject([
      {place: 'Springfield', kind: 'city', country: 'Exampleland'},
      {place: 'Old Town', kind: 'neighborhood', within: {_ref: baseId(created[0]._id)}},
    ])
    expect(within).toBe(baseId(created[1]._id))
  })

  test('the same name in another country or city is another place', () => {
    expect(where([{...springfield, country: 'Otherland'}], {neighborhood: null}).created).toHaveLength(1)
    const elsewhere = {...oldTown, within: 'city2'}
    expect(where([springfield, elsewhere]).created).toMatchObject([{place: 'Old Town', within: {_ref: 'city1'}}])
    // Without a link there is no telling which city it is in.
    expect(where([springfield, {...oldTown, within: undefined}])).toMatchObject({within: 'city1', created: []})
  })

  test('what you chose is kept, and a city or home is never inside something', () => {
    const chosen = {...hall, within: {_type: 'reference', _ref: 'hood1'}}
    expect(where([springfield, oldTown], {neighborhood: null}, chosen).values).not.toHaveProperty('within')
    expect(where([springfield], {kind: 'home'})).toMatchObject({values: {kind: 'home'}, created: []})
    expect(where([springfield], {}, {...hall, kind: 'home'}).within).toBeUndefined()
    expect(where([], {name: 'Springfield', kind: 'city'}, {...hall, place: 'Springfield'}).created).toEqual([])
  })

  test('a place outside any city keeps its country', () => {
    const park = where([], {neighborhood: null, city: null, kind: 'park'})
    expect(park.values).toMatchObject({country: 'Exampleland'})
    expect(park.created).toEqual([])
  })

  test('a city named in the same memo is used', () => {
    const city: Doc = {_id: 'drafts.l2', _type: 'location', place: 'Springfield'}
    const answers = [at, {name: 'Springfield', kind: 'city', country: 'Exampleland'}]
    const found = readDetails(
      {items: answers.map((place, i) => ({n: i + 1, identified: true, place: {...place, neighborhood: null}}))},
      [hall, city].map((doc) => ({doc, clues: []})),
      known,
      'AI',
    )
    expect(found.created).toEqual([])
    expect(found.values.get(hall._id)!.within).toMatchObject({_ref: 'l2', _weak: true})
  })

  test('the AI is told which areas there are', () => {
    expect(describeAreas([springfield, oldTown, {_id: 'x', place: 'Test Hall', kind: 'venue'}])).toBe(
      'city: Springfield, Exampleland\nneighborhood: Old Town, Springfield',
    )
  })

  test('filling in a published place publishes its new neighborhood and city, city first', async () => {
    const place = {...hall, _id: 'l1', lookup: 'wanted'}
    const studio = fakeStudio(place, () => ({items: [{n: 1, identified: true, place: {...at, lat: 1, lng: 2}}]}))
    await fillDetails(studio.client, 'l1')
    const others = [...studio.store.values()].filter(({_id}) => _id !== 'l1')
    expect(others.map((doc) => doc.place)).toEqual(['Springfield', 'Old Town'])
    expect(others.some(({_id}) => _id.startsWith('drafts.'))).toBe(false)
    expect(studio.now().within).toEqual({_type: 'reference', _ref: others[1]._id})
    expect(JSON.stringify(others)).not.toContain('_weak')
    expect(studio.now().lookup).toBe('done')
  })
})

/** A made-up Wikidata with the films given, all called Emma. */
function wikidata(...films: {id: string; time: string}[]) {
  const claim = (value: object) => [{rank: 'normal', mainsnak: {datavalue: {value}}}]
  const all: Record<string, object> = {
    Q9: {id: 'Q9', labels: {en: {value: 'Ann Example'}}, claims: {P31: claim({id: 'Q5'})}},
  }
  for (const {id, time} of films) {
    all[id] = {
      id,
      labels: {en: {value: 'Emma'}},
      claims: {
        P57: claim({id: 'Q9'}),
        P577: claim({time, precision: 11, calendarmodel: 'http://www.wikidata.org/entity/Q1985727'}),
        P2047: claim({amount: '+124', unit: 'http://www.wikidata.org/entity/Q7727'}),
      },
    }
  }
  const get = vi.fn(async (url: string) => {
    const params = new URL(url).searchParams
    const body =
      params.get('action') === 'wbsearchentities'
        ? {search: films}
        : {entities: Object.fromEntries(params.get('ids')!.split('|').map((id) => [id, all[id]]))}
    return Response.json(body)
  })
  vi.stubGlobal('fetch', get)
  return get
}

function fakeStudio(doc: Doc, answer: () => unknown) {
  const store = new Map<string, Doc>([[doc._id, doc]])
  const patcher = (id: string) => {
    const patch = {
      ifRevisionId: () => patch,
      setIfMissing: () => patch,
      unset: (keys: string[]) => {
        const next = {...store.get(id)!}
        for (const key of keys) delete next[key]
        store.set(id, next)
        return patch
      },
      set: (values: object) => (store.set(id, {...store.get(id)!, ...values}), patch),
      commit: async () => undefined,
    }
    return patch
  }
  const prompt = vi.fn(async () => answer())
  const client = {
    fetch: async (query: string) =>
      query.startsWith('*') ? store.get(doc._id) : {...known, media: [], people: [], sessions: []},
    patch: patcher,
    transaction: () => ({
      createIfNotExists: (created: Doc) => store.set(created._id, created),
      delete: (id: string) => store.delete(id),
      patch: (id: string, build: (patch: unknown) => unknown) => build(patcher(id)),
      commit: async () => undefined,
    }),
    agent: {action: {prompt}},
  } as unknown as SanityClient
  return {client, prompt, store, now: () => store.get(doc._id)!}
}
const film = media('film', {lookup: 'wanted'})
const unknown = {items: [{n: 1, identified: false}]}

test('Wikidata fills in what the AI does not know, and each is asked once', async () => {
  const get = wikidata({id: 'Q1', time: '+2020-02-14T00:00:00Z'})
  const studio = fakeStudio(film, () => unknown)
  await fillDetails(studio.client, film._id)
  expect(studio.now()).toMatchObject({year: 2020, month: 2, day: 14, runtimeMinutes: 124, lookup: 'done'})
  expect(studio.now().filledIn).toContain('made by (Wikidata)')
  expect(studio.now()).not.toHaveProperty('lookupNote')
  expect([...studio.store.values()].filter((doc) => doc._type === 'creator')).toMatchObject([
    {firstName: 'Ann', lastName: 'Example'},
  ])
  expect(studio.prompt).toHaveBeenCalledTimes(1)
  expect(get).toHaveBeenCalledTimes(3)
})

test('two films that both fit leave a gap instead of a guess, unless the year settles it', async () => {
  const both = [
    {id: 'Q1', time: '+2020-02-14T00:00:00Z'},
    {id: 'Q2', time: '+1996-08-02T00:00:00Z'},
  ]
  wikidata(...both)
  const studio = fakeStudio(film, () => unknown)
  await fillDetails(studio.client, film._id)
  expect(studio.now()).not.toHaveProperty('year')
  expect(studio.now().lookupNote).toBe('Not found: year released, made by, runtime.')
  expect(studio.prompt).toHaveBeenCalledTimes(1)

  const dated = fakeStudio(film, () => ({items: [{n: 1, identified: true, released: {year: 1996}}]}))
  await fillDetails(dated.client, film._id)
  expect(dated.now()).toMatchObject({
    month: 8,
    day: 2,
    filledIn: expect.arrayContaining(['year released (AI)', 'day released (Wikidata)']),
  })
})

test('a source that is down does not stop the other', async () => {
  wikidata({id: 'Q1', time: '+2020-02-14T00:00:00Z'})
  const studio = fakeStudio(film, () => {
    throw new Error('No credits left')
  })
  await fillDetails(studio.client, film._id)
  expect(studio.now()).toMatchObject({year: 2020, lookup: 'done'})
  vi.stubGlobal('fetch', async () => new Response('', {status: 429}))
  const down = fakeStudio(film, () => unknown)
  await fillDetails(down.client, film._id)
  expect(down.now().lookupNote).toContain('no answer from Wikidata')
  expect(down.now().lookup).toBe('error')
})

test('something published is filled in where it is, and so is who made it', async () => {
  wikidata({id: 'Q1', time: '+2020-02-14T00:00:00Z'})
  const studio = fakeStudio({...film, _id: 'm1', runtimeMinutes: 100}, () => unknown)
  await fillDetails(studio.client, 'm1')
  expect(studio.now()).toMatchObject({_id: 'm1', year: 2020, runtimeMinutes: 100})
  expect([...studio.store.keys()].filter((id) => id.startsWith('drafts.'))).toEqual([])
  expect(JSON.stringify(studio.now().credits)).not.toContain('_weak')
})

test('a busy catalog is asked again after the time it names', async () => {
  const get = wikidata({id: 'Q1', time: '+2020-02-14T00:00:00Z'})
  get.mockResolvedValueOnce(new Response('', {status: 429, headers: {'retry-after': '0.01'}}))
  const studio = fakeStudio(film, () => unknown)
  await fillDetails(studio.client, film._id)
  expect(studio.now()).toMatchObject({year: 2020, lookup: 'done'})
})

test('something the AI skipped is not reported as not found', async () => {
  wikidata()
  const studio = fakeStudio(film, () => ({items: []}))
  await fillDetails(studio.client, film._id)
  expect(studio.now().lookupNote).toContain('no answer from AI')
  expect(studio.now().lookup).toBe('error')
})

test('a draft from an earlier run is published along with what links to it', async () => {
  const creator = {_id: 'drafts.c1', _type: 'creator', _rev: 'x', kind: 'person', firstName: 'Ann'}
  const credit = {_ref: 'c1', _type: 'reference', _weak: true, _strengthenOnPublish: {type: 'creator'}}
  const work = media('film', {credits: [{creator: credit}]})
  const client = {fetch: async () => [creator]} as unknown as SanityClient
  const {docs, replaced} = await withPublished(client, [work], ['m1'])
  expect(docs).toEqual([
    {_id: 'c1', _type: 'creator', kind: 'person', firstName: 'Ann'},
    {...work, _id: 'm1', credits: [{creator: {_ref: 'c1', _type: 'reference'}}]},
  ])
  expect(replaced).toEqual(['drafts.c1'])
})

test('a new transcript gets its details in the same run', async () => {
  wikidata()
  const answers = [
    {
      people: [],
      entries: [{title: 'Emma', titleAsHeard: 'Emma', category: 'c1', date: '2026-12-29', dateIsCertain: true}],
    },
    {
      items: [
        {n: 1, identified: true, released: {year: 2020, month: 2, day: 14}, credits: [austen], runtimeMinutes: 124},
      ],
    },
  ]
  const memo = {_id: 'drafts.t1', _type: 'transcript', _rev: 'a', status: 'ready', text: 'I saw Emma.', recordedOn: '2026-12-30'}
  const studio = fakeStudio(memo, () => answers.shift())
  await processTranscript(studio.client, memo._id)
  const of = (type: string) => [...studio.store.values()].find((doc) => doc._type === type)!
  expect(of('transcript').status).toBe('done')
  expect(of('media')).toMatchObject({year: 2020, month: 2, day: 14, runtimeMinutes: 124})
  expect(of('creator')).toBeDefined()
  // The runtime is known now, so there is no need to ask how long it took.
  expect(of('session').reviewReasons).toEqual([])
})

test('books and shows are looked up in their own catalogs, and two authors leave a gap', async () => {
  const docs = [
    {title: 'Emma', author_name: ['Jane Austen', 'A Translator'], first_publish_year: 1816},
    {title: 'Emma', author_name: ['Jane Austen'], first_publish_year: 1815},
    {title: 'Emma and more', author_name: ['Someone Else'], first_publish_year: 1900},
  ]
  const get = vi.fn(async (_url: string) => Response.json({docs}))
  vi.stubGlobal('fetch', get)
  expect(await findBook('Emma')).toEqual({
    released: {year: 1815},
    credits: [{kind: 'person', firstName: 'Jane', lastName: 'Austen'}],
  })
  docs.push({title: 'Emma', author_name: ['Someone Else'], first_publish_year: 1950})
  expect(await findBook('Emma')).toBeNull()

  const show = {name: 'Emma', premiered: '2009-10-04', averageRuntime: 60}
  const shows = [{show}, {show: {...show, premiered: '1972-07-20'}}]
  vi.stubGlobal('fetch', async () => Response.json(shows))
  expect(await findShow('Emma')).toBeNull()
  expect(await findShow('Emma', 2009)).toEqual({released: {year: 2009, month: 10, day: 4}, runtimeMinutes: 60})
})

test('a surname keeps its particle', () => {
  expect(personCredit('Anna B. de la Example')).toMatchObject({firstName: 'Anna B.', lastName: 'de la Example'})
  expect(personCredit('Mononym')).toMatchObject({firstName: 'Mononym', lastName: null})
})

test('a cover is stored only if it is small and from an English edition of that very book', async () => {
  const upload = vi.fn(async () => ({_id: 'image-1'}))
  const client = {assets: {upload}} as unknown as SanityClient
  const book = media('book')
  const edition = (title: string, fields: object, author = 'Zoe Example') => ({
    title,
    author_name: [author],
    cover_i: 99,
    editions: {docs: [{key: '/books/1', title: 'Emma', language: ['eng'], ...fields}]},
  })
  const work = {role: 'author', episodes: false, makers: ['Zoë Example']}
  const docs = [
    edition('Emma', {cover_i: 1}, 'Someone Else'),
    edition('Emma', {cover_i: 3, language: ['fre']}),
    edition('Emma', {cover_i: 4, title: 'The Emma Cycle'}),
    edition('Emma', {cover_i: 5, subtitle: 'Box set'}),
    edition('Emma & Emma Returns', {cover_i: 6}),
    edition('Emma', {cover_i: 2}),
  ]
  const serve = (large: number, medium: number) =>
    vi.fn(async (url: string) =>
      url.includes('search.json')
        ? Response.json({docs})
        : new Response(new Uint8Array(url.includes('-L') ? large : medium), {headers: {'content-type': 'image/jpeg'}}),
    )
  const get = serve(MOST_BYTES + 1, 1000)
  vi.stubGlobal('fetch', get)
  expect(await findCover(client, book, work)).toMatchObject({cover: {asset: {_ref: 'image-1'}}, from: 'Open Library'})
  expect(get.mock.calls.at(-1)![0]).toContain('/b/id/2-M.jpg')
  expect(upload).toHaveBeenCalledTimes(1)

  vi.stubGlobal('fetch', serve(MOST_BYTES + 1, MOST_BYTES + 1))
  expect(await findCover(client, book, work)).toBeNull()
  expect(await findCover(client, book, {...work, makers: []})).toBeNull()
  expect(await findCover(client, media('film'), {...work, role: 'director'})).toBeNull()
  expect(upload).toHaveBeenCalledTimes(1)
})
