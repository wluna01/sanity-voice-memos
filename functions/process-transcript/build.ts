import {createHash} from 'node:crypto'
import {containsPhrase, normalize, sameText} from './text'
import {personKey, resolvePerson} from './people'
import {findCategory} from './categories'
import type {Doc, Existing, Extracted, MentionedPerson} from './types'

const DRAFT = 'drafts.'
export const baseId = (id: string) => (id.startsWith(DRAFT) ? id.slice(DRAFT.length) : id)

// IDs are derived from the content, so running a transcript twice can't create the same thing twice.
const makeId = (type: string, ...parts: (string | number | null)[]) =>
  `${type}-${createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24)}`

/** One item per document, whether it exists as a draft, a published document or both. */
export function collapse<T extends {_id: string}>(docs: T[]): (T & {published: boolean})[] {
  const byId = new Map<string, T & {published: boolean}>()
  for (const doc of docs) {
    const _id = baseId(doc._id)
    const isDraft = doc._id !== _id
    const seen = byId.get(_id)
    // The draft holds the newest edits, so its values win.
    if (!seen) byId.set(_id, {...doc, _id, published: !isDraft})
    else byId.set(_id, {...(isDraft ? doc : seen), _id, published: seen.published || !isDraft})
  }
  return [...byId.values()]
}

function isRealDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const parsed = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date)
}

/**
 * A title for the transcript, made from its entries. They already leave out private topics, so it does too.
 */
export function titleFrom(entries: Extracted[]): string | null {
  const main = entries.filter((entry) => entry.progress !== 'mentioned')
  const titles = [...new Set((main.length ? main : entries).map((entry) => entry.partOf ?? entry.title))]
  if (!titles.length) return null
  const more = titles.length - 3
  return titles.slice(0, 3).join(', ') + (more > 0 ? ` and ${more} more` : '')
}

export interface Transcript {
  _id: string
  text: string
  recordedOn: string
}

export interface Plan {
  docs: Doc[]
  /** Published-style IDs of every session this transcript led to, including ones from an earlier run. */
  sessionIds: string[]
}

/**
 * Turns the AI's answers into draft documents, with the reasons each one needs a look.
 * Nothing here is published, and documents that already exist are linked to but never changed.
 */
export function buildPlan(options: {
  transcript: Transcript
  entries: Extracted[]
  mentioned: MentionedPerson[]
  existing: Existing
  now: string
}): Plan {
  const {transcript, entries, mentioned, existing, now} = options
  const created = new Map<string, Doc>()
  const sessionIds: string[] = []

  const media = collapse(existing.media)
  const categories = collapse(existing.categories)
  const people = collapse(existing.people)
  const locations = collapse(existing.locations)
  const sessions = collapse(existing.sessions)

  /** Drafts may only point at unpublished documents weakly; publishing makes the link strong. */
  const link = (type: string, id: string, published: boolean) => ({
    _type: 'reference',
    _ref: id,
    ...(published ? {} : {_weak: true, _strengthenOnPublish: {type}}),
  })
  const keyed = <T extends {_ref: string}>(refs: T[]) =>
    [...new Map(refs.map((ref) => [ref._ref, ref])).values()].map((ref) => ({...ref, _key: ref._ref}))

  const linkByName = <T extends {_id: string; published: boolean}>(
    type: string,
    known: T[],
    nameOf: (doc: T) => string | undefined,
    name: string,
    fields: Record<string, unknown>,
    reasons: string[],
  ) => {
    const matches = known.filter((doc) => sameText(nameOf(doc), name))
    if (matches.length > 1) reasons.push(`More than one ${type} is called "${name}".`)
    if (matches.length) return link(type, matches[0]._id, matches[0].published)
    const id = makeId(type, normalize(name))
    if (!created.has(id)) created.set(id, {_id: DRAFT + id, _type: type, ...fields})
    reasons.push(`"${name}" is a new ${type}.`)
    return link(type, id, false)
  }

  /** The category an activity belongs to, drafted if it is new. */
  const categorize = (entry: Extracted, reasons: string[]) => {
    const {category, newCategory} = entry
    const known =
      findCategory(categories, category) ?? categories.find((doc) => sameText(doc.name, newCategory))
    if (known) {
      return {ref: link('category', known._id, known.published), id: known._id, sittings: known.sittings}
    }
    if (!newCategory) {
      reasons.push('Choose a category for it.')
      return {ref: undefined, id: null, sittings: undefined}
    }
    const id = makeId('category', normalize(newCategory))
    const sittings = entry.progress && entry.progress !== 'mentioned' ? 'several' : 'one'
    created.set(id, {_id: DRAFT + id, _type: 'category', name: newCategory, sittings, firstSeen: now})
    reasons.push(`"${newCategory}" is a new category.`)
    return {ref: link('category', id, false), id, sittings}
  }

  entries.forEach((entry) => {
    const reasons: string[] = []

    // What it was
    let mediaLink: ReturnType<typeof link> | undefined
    let runtime: number | undefined
    let sittings: string | undefined
    let categoryId: string | null = null
    if (entry.category || entry.newCategory) {
      const category = categorize(entry, reasons)
      categoryId = category.id
      sittings = category.sittings
      // A film and a book can share a title.
      const [match, ...others] = media.filter(
        (doc) => doc.category === categoryId && sameText(doc.title, entry.title),
      )
      runtime = match?.runtimeMinutes
      if (others.length) reasons.push(`More than one activity is called "${entry.title}".`)
      if (match) {
        mediaLink = link('media', match._id, match.published)
        if (!match.published) reasons.push(`"${entry.title}" itself has not been reviewed yet.`)
      } else {
        const id = makeId('media', categoryId, normalize(entry.title))
        if (!created.has(id)) {
          created.set(id, {
            _id: DRAFT + id,
            _type: 'media',
            title: entry.title,
            ...(category.ref && {category: category.ref}),
          })
        }
        mediaLink = link('media', id, false)
      }
      if (!entry.titleAsHeard || !containsPhrase(transcript.text, entry.titleAsHeard)) {
        reasons.push('The title was not found in the transcript.')
      } else if (entry.partOf) {
        reasons.push(`The transcript says "${entry.titleAsHeard}", which was split into separate works.`)
      } else if (!sameText(entry.title, entry.titleAsHeard)) {
        reasons.push(`The transcript says "${entry.titleAsHeard}", read as "${entry.title}".`)
      }
    }

    // A time given for a whole set would be counted once for every work in it
    const set = entry.partOf ? entries.filter((other) => sameText(other.partOf, entry.partOf)) : []
    const repeated = set.length > 1 && set.every((other) => other.minutes === entry.minutes)
    const minutes = repeated ? null : entry.minutes
    if (repeated && entry.minutes) {
      reasons.push(`${entry.minutes} minutes was given for all of "${entry.partOf}", so it was left out here.`)
    }

    // When, and for how long
    let date: string | null = null
    if (!entry.date || !isRealDate(entry.date)) reasons.push('The date is missing.')
    else {
      date = entry.date
      if (date > transcript.recordedOn) reasons.push('The date is after the recording.')
      if (!entry.dateIsCertain) reasons.push('The date is a guess.')
    }
    // The time spent on a book, show or game is estimated from the activity, so its absence is nothing to check.
    const inOneGo = sittings === undefined || sittings === 'one'
    if (inOneGo && entry.progress === null && !minutes && !entry.partOf && !runtime) {
      reasons.push('No duration was mentioned.')
    }

    // Thoughts: a phrase is only marked as a quote if it really is in the transcript
    const spans = entry.thoughts.map((piece, i, all) => {
      const real = piece.quote && containsPhrase(transcript.text, piece.text)
      if (piece.quote && !real) reasons.push(`Not an exact quote: "${piece.text}".`)
      const next = all[i + 1]
      const space = next && !/^[\p{P}\s]/u.test(next.text) ? ' ' : ''
      return {text: piece.text, space, real}
    })
    const children = spans.flatMap(({text, space, real}, i) => [
      {_key: `s${i}`, _type: 'span', text: real ? text : text + space, marks: real ? ['quote'] : []},
      ...(real && space ? [{_key: `s${i}b`, _type: 'span', text: space, marks: []}] : []),
    ])

    const peopleLinks = entry.people.flatMap((key) => {
      const person = mentioned.find((candidate) => candidate.key === key)
      if (!person) {
        reasons.push('Someone who was there could not be identified.')
        return []
      }
      const resolution = resolvePerson(person, people)
      if (resolution.reason) reasons.push(resolution.reason)
      if (resolution.kind === 'unclear') return []
      if (resolution.kind === 'known') {
        const known = people.find((doc) => doc._id === resolution.person._id)!
        return [link('person', known._id, known.published)]
      }
      const {firstName, lastName, context} = person
      const id = makeId('person', ...personKey(person))
      created.set(id, {
        _id: DRAFT + id,
        _type: 'person',
        firstName,
        ...(lastName && {lastName}),
        ...(context && {context}),
      })
      return [link('person', id, false)]
    })
    const locationLink = entry.location
      ? linkByName(
          'location',
          locations,
          (doc) => doc.place,
          entry.location,
          {place: entry.location},
          reasons,
        )
      : undefined

    const id = makeId('session', baseId(transcript._id), categoryId, normalize(entry.title), date)
    if (
      date &&
      sessions.some(
        (doc) =>
          doc._id !== id &&
          doc.date === date &&
          (mediaLink ? doc.media === mediaLink._ref : sameText(doc.title, entry.title)),
      )
    ) {
      reasons.push('There is already an entry for this on the same date.')
    }
    reasons.push(...entry.doubts)

    if (sessionIds.includes(id)) return
    sessionIds.push(id)
    created.set(id, {
      _id: DRAFT + id,
      _type: 'session',
      title: entry.title,
      ...(mediaLink && {media: mediaLink}),
      ...(date && {date}),
      ...(entry.progress && {progress: entry.progress}),
      ...(minutes && {minutes}),
      ...(entry.episodes && {episodes: entry.episodes}),
      isDateOut: entry.isDateOut,
      ...(peopleLinks.length && {people: keyed(peopleLinks)}),
      ...(locationLink && {location: locationLink}),
      ...(children.length && {
        thoughts: [{_key: 'thoughts', _type: 'block', style: 'normal', markDefs: [], children}],
        thoughtsByAi: true,
      }),
      transcript: {_type: 'reference', _ref: baseId(transcript._id), _weak: true},
      reviewReasons: [...new Set(reasons)],
    })
  })

  // Anything that already exists, as a draft or published, is left exactly as it is.
  const known = new Set(
    [existing.media, existing.categories, existing.people, existing.locations, existing.sessions]
      .flat()
      .map((doc) => baseId(doc._id)),
  )
  return {docs: [...created.values()].filter((doc) => !known.has(baseId(doc._id))), sessionIds}
}
