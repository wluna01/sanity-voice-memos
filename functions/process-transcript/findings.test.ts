import {expect, test, vi} from 'vitest'
import type {SanityClient} from '@sanity/client'
import {keepAnswers, type Finding} from './findings'
import {processTranscript} from './process'
import type {Doc} from './types'

const TEXT = 'Robin and I saw Emma. I loved hairy. Then we had lunch at the Blue Door. I want to see Jaws.'
const base = {category: 'c1', dateIsCertain: true, people: [], thoughts: [], doubts: []}
const first = {
  people: [{key: 'a', heardAs: 'Robin', firstName: 'Robin', lastName: null, context: null, match: null, couldBe: []}],
  entries: [
    {
      ...base,
      title: 'Emma',
      titleAsHeard: 'Emma',
      date: '2026-12-29',
      dateIsCertain: false,
      people: ['a'],
      location: 'Blue Door',
      thoughts: [{text: 'I loved Harry.', quote: false}],
      doubts: ['I took “hairy” to mean Harry.'],
    },
    {...base, title: 'Jaws', titleAsHeard: 'Jaws', date: '2026-12-30', progress: 'mentioned'},
  ],
}

/** A studio with one transcript. Answers are given in turn, and details are always unknown. */
function studio(...answers: unknown[]) {
  const id = 'drafts.t1'
  const store = new Map<string, Doc>()
  store.set(id, {_id: id, _type: 'transcript', _rev: 'a', text: TEXT, recordedOn: '2026-12-30', status: 'read'})
  const categories = [{_id: 'museum', name: 'Museum', sittings: 'one'}]
  const patcher = (target: string) => {
    const change = (values: object) => store.set(target, {...store.get(target)!, ...values})
    const patch = {
      ifRevisionId: () => patch,
      unset: (fields: string[]) => {
        const kept = Object.entries(store.get(target)!).filter(([field]) => !fields.includes(field))
        store.set(target, Object.fromEntries(kept) as Doc)
        return patch
      },
      setIfMissing: (values: object) => (change({...values, ...store.get(target)}), patch),
      set: (values: object) => (change(values), patch),
      commit: async () => undefined,
    }
    return patch
  }
  const memoPrompts: string[] = []
  const recordingDates: string[] = []
  const prompt = vi.fn(async (request: {instructionParams: Record<string, string>}) => {
    if (!request.instructionParams.transcript) return {items: []}
    memoPrompts.push(request.instructionParams.checked)
    recordingDates.push(request.instructionParams.recordedOn)
    return answers.shift()
  })
  const existing = () => ({categories, media: [], people: [], locations: [], sessions: [], creators: []})
  const client = {
    fetch: async (query: string) => (query.startsWith('*') ? store.get(id) : existing()),
    patch: patcher,
    transaction: () => ({
      createIfNotExists: (doc: Doc) => store.set(doc._id, doc),
      delete: (target: string) => store.delete(target),
      patch: (target: string, build: (patch: unknown) => unknown) => build(patcher(target)),
      commit: async () => undefined,
    }),
    agent: {action: {prompt}},
  } as unknown as SanityClient
  const transcript = () => store.get(id)!
  const of = (type: string) => [...store.values()].filter((doc) => doc._type === type)
  // An entry about an activity has no name of its own.
  const activities = () =>
    of('session').map(({media, title}) => {
      expect(title).toBeUndefined()
      const {_ref} = media as {_ref: string}
      return (store.get(_ref) ?? store.get(`drafts.${_ref}`))?.title
    })
  return {
    memoPrompts,
    recordingDates,
    activities,
    transcript,
    categories,
    findings: () => transcript().findings as Finding[],
    of,
    run: async (status: string, values: object = {}) => {
      store.set(id, {...transcript(), ...values, status})
      await processTranscript(client, id)
    },
    judge: (text: string, verdict: Finding['verdict'], correction?: string) => {
      const findings = (transcript().findings as Finding[]).map((each) =>
        each.text.includes(text) ? {...each, verdict, correction} : each,
      )
      store.set(id, {...transcript(), findings})
    },
  }
}

test('reading a memo lists what was understood and creates nothing', async () => {
  const fake = studio(first)
  await fake.run('read')
  expect(fake.transcript().status).toBe('check')
  expect(fake.findings().map(({kind, text, detail}) => [kind, text, detail])).toEqual([
    ['work', 'Emma', 'Museum · 2026-12-29 (a guess) · new activity'],
    ['work', 'Jaws', 'Museum · only mentioned · 2026-12-30 · new activity'],
    ['person', 'Robin', 'new person'],
    ['place', 'Blue Door', 'new location'],
    ['assumption', 'I took “hairy” to mean Harry.', 'Emma'],
  ])
  expect(fake.of('session')).toEqual([])
  expect(fake.of('media')).toEqual([])
})

test('what was checked is created without reading the memo again, and is not asked about twice', async () => {
  const fake = studio(first)
  await fake.run('read')
  // A category added in between must not shift the AI's labels.
  fake.categories.unshift({_id: 'art', name: 'Art gallery', sittings: 'one'})
  await fake.run('ready')
  expect(fake.memoPrompts).toHaveLength(1)
  expect(fake.activities()).toEqual(['Emma', 'Jaws'])
  expect(fake.of('media').map(({category}) => (category as {_ref: string})._ref)).toEqual(['museum', 'museum'])
  expect(fake.of('session')[0].reviewReasons).toEqual(['No duration was mentioned.'])
  await fake.run('ready')
  expect(fake.memoPrompts).toHaveLength(1)
})

test('what was confirmed is published, and only the entries stay drafts', async () => {
  const fake = studio(first)
  await fake.run('read')
  await fake.run('ready')
  for (const type of ['media', 'person', 'location']) {
    expect(fake.of(type).length).toBeGreaterThan(0)
    for (const doc of fake.of(type)) expect(doc._id).not.toMatch(/^drafts\./)
  }
  for (const doc of fake.of('session')) {
    expect(doc._id).toMatch(/^drafts\./)
    // Ordinary links, which the studio has nothing to say about.
    expect(JSON.stringify([doc.media, doc.people, doc.location])).not.toContain('_weak')
  }
  expect(fake.transcript()._id).toBe('drafts.t1')
})

test('something marked as wrong is never created', async () => {
  const fake = studio(first)
  await fake.run('read')
  for (const wrong of ['Jaws', 'Robin', 'Blue Door']) fake.judge(wrong, 'wrong')
  await fake.run('ready')
  expect(fake.activities()).toEqual(['Emma'])
  expect(fake.of('person')).toEqual([])
  expect(fake.of('location')).toEqual([])
  expect(fake.of('session')[0]).not.toHaveProperty('people')
  expect(fake.memoPrompts).toHaveLength(1)
})

test('a correction is given to the AI once, and the result is what gets created', async () => {
  const [emma, jaws] = first.entries
  const fixed = {...emma, thoughts: [{text: 'I loved Harriet.', quote: false}], doubts: []}
  const extra = {...jaws, title: 'Surprise'}
  const fake = studio(first, {people: first.people, entries: [fixed, extra]})
  await fake.run('read')
  fake.judge('hairy', 'fix', 'I meant Harriet')
  fake.judge('Jaws', 'wrong')
  await fake.run('ready')
  expect(fake.memoPrompts).toHaveLength(2)
  expect(fake.memoPrompts[0]).toBe('(nothing yet)')
  expect(fake.memoPrompts[1]).toContain('The speaker says: I meant Harriet')
  expect(fake.memoPrompts[1]).toContain('WRONG, leave it out. work: Jaws')
  expect(JSON.stringify(fake.of('session')[0].thoughts)).toContain('Harriet')
  expect(fake.of('session')[1].reviewReasons).toContain('This was not in the list you checked.')
  // So it waits for you, together with its entry.
  expect(fake.of('media').map(({_id, title}) => [title, String(_id).startsWith('drafts.')])).toEqual([
    ['Emma', false],
    ['Surprise', true],
  ])
  await fake.run('ready')
  expect(fake.memoPrompts).toHaveLength(2)
})

test('a rejected assumption has the memo read again without the doubtful words', async () => {
  const fake = studio(first, first)
  await fake.run('read')
  fake.judge('hairy', 'wrong', 'text left from the pencil')
  await fake.run('ready')
  expect(fake.memoPrompts).toHaveLength(2)
  expect(fake.memoPrompts[1]).toContain('Leave out both what was heard and what you took it to be.')
  expect(fake.memoPrompts[1]).not.toContain('text left')
})

test('a pencil without a correction counts as right', async () => {
  const fake = studio(first)
  await fake.run('read')
  fake.judge('Emma', 'fix')
  await fake.run('ready')
  expect(fake.memoPrompts).toHaveLength(1)
  expect(fake.activities()).toEqual(['Emma', 'Jaws'])
  expect(fake.of('session')[0].reviewReasons).toEqual(['No duration was mentioned.'])
})

test("using the memo's own date works the other dates out again and keeps the answers", async () => {
  const [emma, jaws] = first.entries
  const moved = [
    {...emma, date: '2026-11-29'},
    {...jaws, date: '2026-11-30'},
  ]
  const statedDate = '2026-11-30'
  const fake = studio({...first, statedDate}, {...first, entries: moved, statedDate}, first)
  await fake.run('read')
  expect(fake.transcript().statedDate).toBe(statedDate)
  fake.judge('Jaws', 'wrong')
  await fake.run('read', {recordedOn: statedDate})
  expect(fake.recordingDates[1]).toBe('Monday 2026-11-30')
  // The old dates must not be given to the AI as checked.
  expect(fake.memoPrompts[1]).toContain('RIGHT. work: Emma (Museum · new activity)')
  expect(fake.memoPrompts[1]).not.toContain('2026-12')
  expect(fake.findings().flatMap(({kind, text, date, verdict}) => (kind === 'work' ? [[text, date, verdict]] : []))).toEqual([
    ['Emma', '2026-11-29', undefined],
    ['Jaws', '2026-11-30', 'wrong'],
  ])
  await fake.run('read')
  expect(fake.memoPrompts[2]).toContain('2026-11-29')
  expect(fake.transcript()).not.toHaveProperty('statedDate')
})

test('answers are kept when the memo is read again', () => {
  const make = (key: string, extra: object = {}): Finding => ({
    _key: key,
    _type: 'finding',
    kind: 'work',
    text: key,
    ...extra,
  })
  const before = [make('a', {verdict: 'right'}), make('b', {verdict: 'fix', correction: 'x'}), make('c')]
  expect(keepAnswers([make('a'), make('d')], before)).toEqual([
    make('a', {verdict: 'right'}),
    make('d'),
    make('b', {verdict: 'fix', correction: 'x'}),
  ])
})

test('an empty memo says so', async () => {
  const fake = studio({people: [], entries: []})
  await fake.run('read')
  expect(fake.transcript()).toMatchObject({
    status: 'readError',
    error: 'Nothing to record was found in this transcript.',
  })
})
