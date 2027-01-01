import {describe, expect, test, vi} from 'vitest'
import type {SanityClient} from '@sanity/client'
import {collectDrafts, toPublished} from '../../studio/plugins/lifeLog/linkedDrafts'
import {buildPlan, titleFrom} from './build'
import {parseEntries, parsePeople} from './parse'
import {describeCategories} from './categories'
import {describePeople} from './people'
import {processTranscript} from './process'
import {containsPhrase} from './text'
import type {Doc, Existing} from './types'

const MEMO =
  "So last night I finally saw Dune Part Two with Sam. I kept checking my watch in the second hour, but I'd see it again on the biggest screen I can find."

const nothing: Existing = {
  categories: [
    {_id: 'film', name: 'Film', sittings: 'one', madeBy: 'director'},
    {_id: 'book', name: 'Book', sittings: 'several', madeBy: 'author'},
    {_id: 'museum', name: 'Museum', sittings: 'one'},
    {_id: 'gym', name: 'Gym', sittings: 'several'},
  ],
  media: [],
  people: [],
  locations: [],
  sessions: [],
  creators: [],
}
const transcript = {_id: 'drafts.memo1', text: MEMO, recordedOn: '2026-12-30'}

const dune = {
  title: 'Dune: Part Two',
  titleAsHeard: 'Dune Part Two',
  category: 'c1',
  date: '2026-12-29',
  dateIsCertain: true,
  minutes: 166,
  people: ['a'],
  thoughts: [
    {text: 'Loved it but found it long:', quote: false},
    {text: 'I kept checking my watch in the second hour', quote: true},
    {text: '.', quote: false},
  ],
  doubts: [],
}
const sam = {_id: 'sam', firstName: 'Sam'}
const someone = {
  key: 'a',
  heardAs: 'Sam',
  firstName: 'Sam',
  lastName: null,
  context: null,
  match: null,
  couldBe: [],
}
const knownSam = {...someone, match: 'p1'}

function plan(
  entry: object,
  existing: Existing = nothing,
  who: object = existing.people.length ? knownSam : someone,
) {
  const answer = {people: [who], entries: [entry]}
  const result = buildPlan({
    transcript,
    entries: parseEntries(answer),
    mentioned: parsePeople(answer),
    existing,
    now: '2026-12-31T00:00:00Z',
  })
  const session = result.docs.find((doc) => doc._type === 'session')!
  return {...result, session, reasons: session.reviewReasons as string[]}
}

test('the AI is given the categories', () => {
  expect(describeCategories(nothing.categories)).toBe('c1: Film\nc2: Book\nc3: Museum\nc4: Gym')
})

describe('categories', () => {
  const filed = (changes: object, existing = nothing) => {
    const {docs, reasons} = plan({...dune, ...changes}, {...existing, people: [sam]})
    const of = (type: string) => docs.filter((doc) => doc._type === type)
    return {media: of('media')[0], added: of('category'), reasons}
  }

  test('a known one is used, also when the AI calls it new', () => {
    const film = {_type: 'reference', _ref: 'film'}
    expect(filed({}).media.category).toEqual(film)
    const again = filed({category: null, newCategory: 'film'})
    expect(again.media.category).toEqual(film)
    expect(again.added).toEqual([])
  })

  test('a new one is drafted and flagged', () => {
    const {media, added, reasons} = filed({category: null, newCategory: 'Art gallery'})
    expect(added).toMatchObject([{name: 'Art gallery', sittings: 'one'}])
    expect(media.category).toMatchObject({_ref: added[0]._id.replace('drafts.', ''), _weak: true})
    expect(reasons).toEqual(['"Art gallery" is a new category.'])
    const slow = filed({category: null, newCategory: 'Knitting', progress: 'ongoing'})
    expect(slow.added).toMatchObject([{name: 'Knitting', sittings: 'several'}])
  })

  test('a gym visit works without a duration or an end', () => {
    const visit = {title: 'Gym', category: 'c4', progress: null, minutes: null}
    expect(filed(visit).reasons).not.toContain('No duration was mentioned.')
  })

  test('one that does not exist leaves the choice to you', () => {
    const {media, reasons} = filed({category: 'c99'})
    expect(media).not.toHaveProperty('category')
    expect(reasons).toEqual(['Choose a category for it.'])
  })

  test('a film and a book with the same title stay separate', () => {
    const existing = {...nothing, media: [{_id: 'book1', title: 'Dune: Part Two', category: 'book'}]}
    expect(filed({}, existing).media).toBeDefined()
    expect(filed({category: 'c2'}, existing).media).toBeUndefined()
  })
})

test('quotes match on words, ignoring case, spacing and punctuation', () => {
  expect(containsPhrase(MEMO, 'i kept checking my watch in the second hour!')).toBe(true)
  expect(containsPhrase(MEMO, 'I’d see it again')).toBe(true)
  expect(containsPhrase(MEMO, 'kept checking my phone')).toBe(false)
  expect(containsPhrase(MEMO, 'ept checking')).toBe(false)
  expect(containsPhrase(MEMO, '...')).toBe(false)
})

test('a clear entry has nothing to check, and every document is a draft', () => {
  const {docs, reasons} = plan(dune, {...nothing, people: [sam]})
  expect(reasons).toEqual([])
  expect(docs.map((doc) => doc._type).sort()).toEqual(['media', 'session'])
  expect(docs.every((doc) => doc._id.startsWith('drafts.'))).toBe(true)
})

test('quotes are marked inline with sensible spacing', () => {
  const [block] = plan(dune).session.thoughts as {children: {text: string; marks: string[]}[]}[]
  expect(block.children.map((span) => span.text).join('')).toBe(
    'Loved it but found it long: I kept checking my watch in the second hour.',
  )
  expect(block.children.filter((span) => span.marks.includes('quote')).map((span) => span.text)).toEqual([
    'I kept checking my watch in the second hour',
  ])
})

test('an invented quote is flagged and not shown as a quote', () => {
  const {session, reasons} = plan({...dune, thoughts: [{text: 'the best film ever', quote: true}]})
  expect(reasons).toContain('Not an exact quote: "the best film ever".')
  expect(JSON.stringify(session.thoughts)).not.toContain('"quote"')
})

test('problems are given as reasons', () => {
  const reasonsFor = (changes: object) => plan({...dune, ...changes}, {...nothing, people: [sam]}).reasons
  expect(reasonsFor({date: '2027-01-02'})).toEqual(['The date is after the recording.'])
  expect(reasonsFor({date: '2026-02-30'})).toEqual(['The date is missing.'])
  expect(reasonsFor({dateIsCertain: false})).toEqual(['The date is a guess.'])
  expect(reasonsFor({minutes: null})).toEqual(['No duration was mentioned.'])
  expect(reasonsFor({titleAsHeard: 'June'})).toEqual(['The title was not found in the transcript.'])
  expect(reasonsFor({people: ['z']})).toEqual(['Someone who was there could not be identified.'])
  expect(reasonsFor({doubts: ['Not sure.']})).toEqual(['Not sure.'])
})

test('books need no duration, whatever their progress', () => {
  const book = {
    ...dune,
    title: 'Emma',
    category: 'c2',
    minutes: null,
    titleAsHeard: 'Dune Part Two',
    people: [],
  }
  const ongoing = plan({...book, progress: 'ongoing'})
  expect(ongoing.session.progress).toBe('ongoing')
  expect(ongoing.reasons).not.toContain('No duration was mentioned.')
  expect(plan({...book, progress: 'finished'}).reasons).not.toContain('No duration was mentioned.')
  expect(plan({...dune, minutes: null, progress: 'mentioned'}).reasons).not.toContain(
    'No duration was mentioned.',
  )
  expect(plan({...book, progress: 'paused'}).session).not.toHaveProperty('progress')
})

test('an ordinal written as a number is the same title', () => {
  expect(containsPhrase('we saw the 7th seal', 'The Seventh Seal')).toBe(true)
})

test('a transcript is titled after what it covers', () => {
  const titled = (...entries: object[]) =>
    titleFrom(parseEntries({entries: entries.map((entry) => ({...dune, ...entry}))}))
  expect(titled({title: 'Emma'}, {title: 'Jaws', progress: 'mentioned'})).toBe('Emma')
  expect(titled({title: 'A'}, {title: 'B'}, {title: 'C'}, {title: 'C'}, {title: 'D'})).toBe(
    'A, B, C and 1 more',
  )
  expect(titled()).toBeNull()
})

test('a set becomes one entry per work, without repeating the total time', () => {
  const part = {...dune, titleAsHeard: 'Dune Part Two', partOf: 'the Dune films', people: [], minutes: 320}
  const answer = {people: [], entries: [{...part, title: 'Dune'}, {...part, title: 'Dune: Part Two'}]}
  const entries = parseEntries(answer)
  const {docs, sessionIds} = buildPlan({
    transcript,
    entries,
    mentioned: [],
    existing: nothing,
    now: '2026-12-31T00:00:00Z',
  })
  expect(docs.filter((doc) => doc._type === 'media').map((doc) => doc.title)).toEqual(['Dune', 'Dune: Part Two'])
  expect(sessionIds).toHaveLength(2)
  for (const session of docs.filter((doc) => doc._type === 'session')) {
    expect(session).not.toHaveProperty('minutes')
    expect(session.reviewReasons).toEqual([
      'The transcript says "Dune Part Two", which was split into separate works.',
      '320 minutes was given for all of "the Dune films", so it was left out here.',
    ])
  }
  expect(titleFrom(entries)).toBe('the Dune films')
  // Times given for each one are kept.
  const own = parseEntries({entries: [{...part, title: 'A', minutes: 100}, {...part, title: 'B', minutes: 120}]})
  const timed = buildPlan({transcript, entries: own, mentioned: [], existing: nothing, now: ''})
  expect(timed.docs.flatMap((doc) => doc.minutes ?? [])).toEqual([100, 120])
})

test('every prompt variable is supplied, and the privacy rule is included', async () => {
  const fake = fakeClient({...transcript, _rev: 'a', status: 'ready'}, {people: [], entries: []})
  await processTranscript(fake.client, 'drafts.memo1')
  const [request] = fake.prompt.mock.calls[0] as unknown as [
    {instruction: string; instructionParams: Record<string, string>},
  ]
  const used = [...request.instruction.matchAll(/\$(\w+)/g)].map((match) => match[1])
  expect(used.sort()).toEqual(Object.keys(request.instructionParams).sort())
  expect(request.instruction).toContain('Ruminations about friends, family or partners')
})

describe('two people with the same name', () => {
  const work = {_id: 'c1', firstName: 'Chris', lastName: 'Lee', context: 'from work'}
  const pickleball = {_id: 'c2', firstName: 'Chris', context: 'from pickleball', otherSpellings: ['Kris']}
  const both = {...nothing, people: [work, pickleball]}
  const chris = {...someone, heardAs: 'Chris', firstName: 'Chris'}
  const linked = (existing: Existing, who: object) => {
    const {session, reasons, docs} = plan(dune, existing, who)
    return {
      ids: ((session.people ?? []) as {_ref: string}[]).map((ref) => ref._ref),
      reasons,
      added: docs.filter((doc) => doc._type === 'person'),
    }
  }

  test('the AI is told what tells them apart', () => {
    expect(describePeople(both.people)).toBe(
      'p1: Chris Lee; known from: from work\np2: Chris; known from: from pickleball; also written: Kris',
    )
  })

  test('a match on context is linked, and shown for checking', () => {
    expect(linked(both, {...chris, match: 'p2'})).toEqual({
      ids: ['c2'],
      reasons: ['Took "Chris" to be Chris (from pickleball), not Chris Lee (from work).'],
      added: [],
    })
  })

  test('nobody is linked or added when it is unclear', () => {
    const reason =
      '"Chris" could be Chris Lee (from work) or Chris (from pickleball), or someone new. Add them under People.'
    for (const who of [{...chris, couldBe: ['p1', 'p2']}, chris, {...chris, match: 'p1', couldBe: ['p2']}]) {
      expect(linked(both, who)).toEqual({ids: [], reasons: [reason], added: []})
    }
  })

  test('someone new with a known name is added separately when the context differs', () => {
    const result = linked({...nothing, people: [work]}, {...chris, context: 'from pickleball'})
    expect(result.added).toMatchObject([{firstName: 'Chris', context: 'from pickleball'}])
    expect(result.reasons).toEqual([
      'Chris (from pickleball) is a new person. You already have Chris Lee (from work).',
    ])
  })

  test('someone mentioned by relationship is matched through how you know them', () => {
    const only = {...nothing, people: [{_id: 'g', firstName: 'Robin', context: 'My girlfriend'}]}
    const girlfriend = {...someone, heardAs: 'my girlfriend', firstName: 'Girlfriend', match: 'p1'}
    expect(linked(only, girlfriend)).toEqual({ids: ['g'], reasons: [], added: []})
    expect(linked(only, {...girlfriend, heardAs: 'my sister'}).reasons).toEqual([
      'Took "my sister" to be Robin (My girlfriend).',
    ])
  })

  test('a known spelling needs no check, and an unknown one does', () => {
    const only = {...nothing, people: [pickleball]}
    expect(linked(only, {...chris, heardAs: 'Kris', match: 'p1'}).reasons).toEqual([])
    expect(linked(only, {...chris, heardAs: 'Crease', firstName: 'Crease', match: 'p1'}).reasons).toEqual([
      'Took "Crease" to be Chris (from pickleball).',
    ])
  })
})

test('known activities are reused, and a repeat on the same date is flagged', () => {
  const existing = {
    ...nothing,
    people: [sam],
    media: [{_id: 'dune2', title: 'Dune: Part Two', category: 'film', runtimeMinutes: 166}],
    sessions: [{_id: 'old', title: 'Dune', date: '2026-12-29', media: 'dune2'}],
  }
  const {docs, session, reasons} = plan({...dune, minutes: null}, existing)
  expect(docs).toHaveLength(1)
  expect(session.media).toEqual({_type: 'reference', _ref: 'dune2'})
  expect(reasons).toEqual(['There is already an entry for this on the same date.'])
})

test('running a transcript again leaves reviewed entries alone', () => {
  const first = plan(dune)
  const published = first.docs.map((doc) => ({...doc, _id: doc._id.replace('drafts.', '')}))
  const of = (type: string) => published.filter((doc) => doc._type === type) as never[]
  const second = buildPlan({
    transcript,
    entries: parseEntries({entries: [dune]}),
    mentioned: parsePeople({people: [knownSam]}),
    existing: {...nothing, media: of('media'), people: of('person'), sessions: of('session')},
    now: '2026-12-31T00:00:00Z',
  })
  expect(second.docs).toEqual([])
  expect(second.sessionIds).toEqual(first.sessionIds)
})

test('publishing an entry includes what it links to, but never the transcript', async () => {
  const {docs, session} = plan(dune)
  const drafts = new Map<string, Doc>(docs.map((doc) => [doc._id, doc]))
  drafts.set('drafts.memo1', {_id: 'drafts.memo1', _type: 'transcript', text: MEMO})
  const found = await collectDrafts([session._id.replace('drafts.', '')], async (id) => drafts.get(id) as never)
  expect(found.map((doc) => doc._type)).toEqual(['media', 'person', 'session'])
  const published = toPublished(found[2])
  expect(published._id).not.toContain('drafts.')
  expect(published).not.toHaveProperty('reviewReasons')
  expect(published.media).toEqual({_type: 'reference', _ref: toPublished(found[0])._id})
  expect(published.transcript).toMatchObject({_weak: true})
  const creator = {...found[0], _type: 'creator', firstName: undefined}
  expect(toPublished({...creator, kind: 'group', name: 'A band'})).toMatchObject({name: 'A band'})
  expect(() => toPublished({...creator, kind: 'person', name: 'A band'})).toThrow('missing: firstName')
  expect(() => toPublished(drafts.get('drafts.memo1') as never)).toThrow("can't be published")
})

function fakeClient(doc: object, answer: unknown) {
  const patches: Record<string, unknown>[] = []
  const created: Doc[] = []
  const patch = {
    ifRevisionId: () => patch,
    unset: () => patch,
    setIfMissing: () => patch,
    set: (values: Record<string, unknown>) => (patches.push(values), patch),
    commit: async () => undefined,
  }
  const transaction = {
    createIfNotExists: (value: Doc) => created.push(value),
    patch: (_id: string, build: (p: typeof patch) => unknown) => build(patch),
    commit: async () => undefined,
  }
  const prompt = vi.fn(async () => answer)
  const client = {
    fetch: async (query: string) => (query.startsWith('*') ? doc : nothing),
    patch: () => patch,
    transaction: () => transaction,
    agent: {action: {prompt}},
  } as unknown as SanityClient
  return {client, prompt, created, statuses: () => patches.map((values) => values.status), patches}
}

test('a ready transcript is claimed, read and marked done', async () => {
  const fake = fakeClient({...transcript, _rev: 'a', status: 'ready'}, {people: [someone], entries: [dune]})
  await processTranscript(fake.client, 'drafts.memo1')
  expect(fake.statuses()).toEqual(['processing', 'done'])
  expect(fake.created.map((doc) => doc._type).sort()).toEqual(['media', 'person', 'session'])
})

test('a transcript that is not ready is ignored, and a bad answer is reported', async () => {
  const idle = fakeClient({...transcript, _rev: 'a', status: 'done'}, {})
  await processTranscript(idle.client, 'drafts.memo1')
  expect(idle.prompt).not.toHaveBeenCalled()

  const bad = fakeClient({...transcript, _rev: 'a', status: 'ready'}, 'sorry')
  await processTranscript(bad.client, 'drafts.memo1')
  expect(bad.statuses()).toEqual(['processing', 'error'])
  expect(bad.created).toEqual([])
})
