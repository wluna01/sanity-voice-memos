import {createHash} from 'node:crypto'
import {categoryRef, findCategory} from './categories'
import {collapse} from './documents'
import {isObject, list, text} from './parse'
import {fullName, refFor, resolvePerson} from './people'
import {containsPhrase, sameText} from './text'
import type {Existing, Extracted, MentionedPerson} from './types'

/** One thing the AI understood, listed on the transcript for you to check before anything is created. */
export interface Finding {
  _key: string
  _type: 'finding'
  kind: 'work' | 'person' | 'place' | 'assumption'
  text: string
  detail?: string
  date?: string
  /** Without one, it counts as right. "fix" goes with a correction, and "wrong" is left out. */
  verdict?: 'right' | 'fix' | 'wrong'
  /** What you meant instead. Only counts with "fix". */
  correction?: string
}

const hash = (...parts: unknown[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24)

const finding = (values: Omit<Finding, '_key' | '_type'>): Finding => ({
  _key: hash(values.kind, values.text, values.date ?? null),
  _type: 'finding',
  ...values,
})

const PROGRESS = {
  mentioned: 'only mentioned',
  started: 'started',
  ongoing: 'partway through',
  finished: 'finished',
}

const personFinding = (person: MentionedPerson, people: Existing['people']): Finding => {
  const resolution = resolvePerson(person, collapse(people))
  const known = resolution.kind === 'known' ? resolution.person : null
  const name = fullName(known ?? person)
  const context = (known ?? person).context
  const heard = sameText(person.heardAs, name) ? null : `heard as “${person.heardAs}”`
  const status =
    resolution.kind === 'unclear' ? resolution.reason : known ? 'already in your people' : 'new person'
  return finding({kind: 'person', text: name, detail: [context, heard, status].filter(Boolean).join(' · ')})
}

/** Everything the AI understood, in the order it is worth checking. */
export function findingsFrom(entries: Extracted[], mentioned: MentionedPerson[], existing: Existing): Finding[] {
  const categories = collapse(existing.categories)
  const media = collapse(existing.media)
  const places = [...new Set(entries.flatMap(({location}) => location ?? []))]
  const present = new Set(entries.flatMap(({people}) => people))
  const all = [
    ...entries.map((entry) => {
      const category = findCategory(categories, entry.category)
      const known = media.some((doc) => doc.category === category?._id && sameText(doc.title, entry.title))
      const heard =
        entry.titleAsHeard && !sameText(entry.titleAsHeard, entry.title) && `heard as “${entry.titleAsHeard}”`
      return finding({
        kind: 'work',
        text: entry.title,
        ...(entry.date && {date: entry.date}),
        detail: [
          category?.name ?? (entry.newCategory && `${entry.newCategory} (new category)`),
          entry.progress && PROGRESS[entry.progress],
          entry.date && (entry.dateIsCertain ? entry.date : `${entry.date} (a guess)`),
          heard,
          (entry.category || entry.newCategory) && (known ? 'already in your activities' : 'new activity'),
        ]
          .filter(Boolean)
          .join(' · '),
      })
    }),
    ...mentioned.filter(({key}) => present.has(key)).map((person) => personFinding(person, existing.people)),
    ...places.map((place) => {
      const known = existing.locations.some((doc) => sameText(doc.place, place))
      return finding({kind: 'place', text: place, detail: known ? 'already in your locations' : 'new location'})
    }),
    ...entries.flatMap(({title, doubts}) =>
      doubts.map((doubt) => finding({kind: 'assumption', text: doubt, detail: title})),
    ),
  ]
  return [...new Map(all.map((each) => [each._key, each])).values()]
}

export function parseFindings(raw: unknown): Finding[] {
  return list(raw).filter((each): each is Finding => isObject(each) && !!text(each._key) && !!text(each.text))
}

const correctionOf = (each: Finding) => (each.verdict === 'fix' ? text(each.correction) : null)
const isRejected = (each: Finding) => each.verdict === 'wrong'
const isRight = (each: Finding) => !isRejected(each) && !correctionOf(each)

/** Answers already given are kept when the memo is read again, so nothing is asked twice. */
export function keepAnswers(fresh: Finding[], before: Finding[]): Finding[] {
  const answered = new Map(before.filter(({verdict}) => verdict).map((each) => [each._key, each]))
  const take = (found: Finding | undefined) => {
    if (found) answered.delete(found._key)
    return found
  }
  const exact = fresh.map(({_key}) => take(answered.get(_key)))
  const kept = fresh.map((each, index) => {
    // With another recording date, the same thing comes back on another day.
    const answer =
      exact[index] ??
      take([...answered.values()].find((old) => old.kind === each.kind && sameText(old.text, each.text)))
    const {verdict, correction} = answer ?? {}
    return {...each, ...(verdict && {verdict}), ...(correction && {correction})}
  })
  return [...kept, ...[...answered.values()].filter((each) => !isRight(each))]
}

/** What the AI is told about your answers. Dates only count if the recording date is still the same. */
export function describeAnswers(findings: Finding[], datesHold: boolean): string {
  const lines = findings.map((each) => {
    const {date} = each
    const detail =
      datesHold || !date
        ? each.detail
        : each.detail
            ?.split(' · ')
            .filter((part) => !part.startsWith(date))
            .join(' · ')
    const what = `${each.kind}: ${each.text}${detail ? ` (${detail})` : ''}`
    const correction = correctionOf(each)
    if (correction) return `- WRONG. ${what}. The speaker says: ${correction}`
    if (!isRejected(each)) return `- RIGHT. ${what}`
    return each.kind === 'assumption'
      ? `- WRONG. ${what}. Don't guess again. Leave out both what was heard and what you took it to be.`
      : `- WRONG, leave it out. ${what}`
  })
  return lines.join('\n') || '(nothing yet)'
}

/** Changes when the memo has to be read again: the text, its date or a correction is different. */
export const basisOf = (memo: string, recordedOn: string, findings: Finding[]) =>
  hash(
    memo,
    recordedOn,
    findings
      // Leaving out a whole item needs no new reading.
      .filter((each) => correctionOf(each) || (each.kind === 'assumption' && isRejected(each)))
      .map((each) => [each._key, correctionOf(each)])
      .sort(),
  )

/** Takes out whatever you rejected, whether or not the AI did. */
export function withoutRejected(
  findings: Finding[],
  entries: Extracted[],
  mentioned: MentionedPerson[],
  existing: Existing,
): {entries: Extracted[]; mentioned: MentionedPerson[]} {
  const rejects = (kind: Finding['kind'], name: string) =>
    findings.some((each) => each.kind === kind && isRejected(each) && sameText(each.text, name))
  const rejectedEntry = ({title, date}: Extracted) => {
    const same = findings.filter((each) => each.kind === 'work' && sameText(each.text, title))
    // The same film on two days is two findings, and only one may be wrong.
    const exact = same.filter((each) => each.date === (date ?? undefined))
    const relevant = exact.length ? exact : same
    return relevant.length > 0 && relevant.every(isRejected)
  }
  const gone = new Set(
    mentioned
      .filter((person) => rejects('person', personFinding(person, existing.people).text))
      .map(({key}) => key),
  )
  return {
    mentioned: mentioned.filter(({key}) => !gone.has(key)),
    entries: entries
      .filter((entry) => !rejectedEntry(entry))
      .map((entry) => ({
        ...entry,
        people: entry.people.filter((key) => !gone.has(key)),
        location: entry.location && rejects('place', entry.location) ? null : entry.location,
      })),
  }
}

export interface Settled {
  /** You have seen this work, or named it in a correction. */
  entry: (entry: Extracted) => boolean
  date: (entry: Extracted) => boolean
  person: (person: MentionedPerson) => boolean
  place: (name: string) => boolean
  doubt: (doubt: string) => boolean
}

/** What you already answered, so the entries don't ask about it again. */
export function settledBy(findings: Finding[], existing: Existing): Settled | undefined {
  if (!findings.length) return undefined
  const corrections = findings.flatMap((each) => correctionOf(each) ?? [])
  const seen = (kind: Finding['kind'], name: string) =>
    findings.some((each) => each.kind === kind && isRight(each) && sameText(each.text, name)) ||
    corrections.some((correction) => containsPhrase(correction, name))
  return {
    entry: ({title}) => seen('work', title),
    date: ({title, date}) =>
      findings.some(
        (each) =>
          each.kind === 'work' && isRight(each) && each.date === date && sameText(each.text, title),
      ),
    person: (person) => seen('person', personFinding(person, existing.people).text),
    place: (name) => seen('place', name),
    doubt: (doubt) => findings.some((each) => each.kind === 'assumption' && sameText(each.text, doubt)),
  }
}

/** The AI's answer as kept on the transcript, with what its labels stood for at the time. */
export interface Reading {
  basis: string
  /** The recording date that the answer's dates were worked out from. */
  recordedOn?: string
  answer: unknown
  categories: string[]
  people: string[]
}

export const saveReading = (basis: string, recordedOn: string, answer: unknown, existing: Existing): string =>
  JSON.stringify({
    basis,
    recordedOn,
    answer,
    categories: collapse(existing.categories).map(({_id}) => _id),
    people: collapse(existing.people).map(({_id}) => _id),
  } satisfies Reading)

export const readingDate = (saved: string | undefined) =>
  saved ? (JSON.parse(saved) as Reading).recordedOn : undefined

/** Reads a kept answer back. Documents may have been added since, so its labels are worked out again. */
export function loadReading(saved: string | undefined, basis: string, existing: Existing): unknown {
  if (!saved) return null
  const reading = JSON.parse(saved) as Reading
  if (reading.basis !== basis || !isObject(reading.answer)) return null
  const relabel = (now: {_id: string}[], then: string[], label: (index: number) => string) => (old: unknown) => {
    const id = then.find((_, index) => label(index) === old)
    const index = now.findIndex(({_id}) => _id === id)
    return index < 0 ? null : label(index)
  }
  const category = relabel(collapse(existing.categories), reading.categories, categoryRef)
  const person = relabel(collapse(existing.people), reading.people, refFor)
  return {
    entries: list(reading.answer.entries).map((entry) =>
      isObject(entry) ? {...entry, category: category(entry.category)} : entry,
    ),
    people: list(reading.answer.people).map((each) =>
      isObject(each)
        ? {...each, match: person(each.match), couldBe: list(each.couldBe).map(person).filter(Boolean)}
        : each,
    ),
  }
}
