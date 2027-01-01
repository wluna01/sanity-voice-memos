import {DRAFT, baseId, collapse, link, makeId} from './documents'
import type {Settled} from './findings'
import {containsPhrase, normalize, sameText} from './text'
import {personKey, resolvePerson} from './people'
import {findCategory} from './categories'
import {isRealDate} from './parse'
import type {Doc, Existing, Extracted, MentionedPerson} from './types'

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

/** Dropped again if the length turns up when the activity's details are filled in. */
export const NO_DURATION = 'No duration was mentioned.'

export interface Transcript {
  _id: string
  text: string
  recordedOn: string
}

export interface Plan {
  docs: Doc[]
  /** Published-style IDs of every session this transcript led to, including ones from an earlier run. */
  sessionIds: string[]
  /** IDs of the unpublished activities, people and places you confirmed on the checklist. */
  confirmed: string[]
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
  /** What you already checked on the transcript. */
  settled?: Settled
}): Plan {
  const {transcript, entries, mentioned, existing, now, settled} = options
  const created = new Map<string, Doc>()
  const sessionIds: string[] = []
  const confirmed = new Set<string>()
  const confirm = (target: ReturnType<typeof link> | undefined) => {
    if (target && '_weak' in target) confirmed.add(target._ref)
  }

  const media = collapse(existing.media)
  const categories = collapse(existing.categories)
  const people = collapse(existing.people)
  const locations = collapse(existing.locations)
  const sessions = collapse(existing.sessions)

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
    // Reasons to look at something you have already checked go nowhere.
    const unless = (checked: boolean | undefined) => (checked ? [] : reasons)
    const seen = settled?.entry(entry)
    if (settled && !seen) reasons.push('This was not in the list you checked.')

    // What it was
    let mediaLink: ReturnType<typeof link> | undefined
    let runtime: number | undefined
    let sittings: string | undefined
    let categoryId: string | null = null
    if (entry.category || entry.newCategory) {
      const category = categorize(entry, entry.newCategory ? unless(seen) : reasons)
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
        if (!match.published) unless(seen).push(`"${entry.title}" itself has not been reviewed yet.`)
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
      if (seen) confirm(mediaLink)
      if (!entry.titleAsHeard || !containsPhrase(transcript.text, entry.titleAsHeard)) {
        unless(seen).push('The title was not found in the transcript.')
      } else if (entry.partOf) {
        unless(seen).push(`The transcript says "${entry.titleAsHeard}", which was split into separate works.`)
      } else if (!sameText(entry.title, entry.titleAsHeard)) {
        unless(seen).push(`The transcript says "${entry.titleAsHeard}", read as "${entry.title}".`)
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
      if (!entry.dateIsCertain) unless(settled?.date(entry)).push('The date is a guess.')
    }
    // The time spent on a book, show or game is estimated from the activity, so its absence is nothing to check.
    const inOneGo = sittings === undefined || sittings === 'one'
    if (inOneGo && entry.progress === null && !minutes && !entry.partOf && !runtime) {
      reasons.push(NO_DURATION)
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
      if (resolution.reason) unless(resolution.kind !== 'unclear' && settled?.person(person)).push(resolution.reason)
      if (resolution.kind === 'unclear') return []
      if (resolution.kind === 'known') {
        const known = people.find((doc) => doc._id === resolution.person._id)!
        const target = link('person', known._id, known.published)
        if (settled?.person(person)) confirm(target)
        return [target]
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
      if (settled?.person(person)) confirm(link('person', id, false))
      return [link('person', id, false)]
    })
    const locationLink = entry.location
      ? linkByName(
          'location',
          locations,
          (doc) => doc.place,
          entry.location,
          {place: entry.location},
          unless(settled?.place(entry.location)),
        )
      : undefined

    if (entry.location && settled?.place(entry.location)) confirm(locationLink)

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
    reasons.push(...entry.doubts.filter((doubt) => !settled?.doubt(doubt)))

    if (sessionIds.includes(id)) return
    sessionIds.push(id)
    created.set(id, {
      _id: DRAFT + id,
      _type: 'session',
      // An entry about an activity goes by that activity's name.
      ...(!mediaLink && {title: entry.title}),
      ...(mediaLink && {media: mediaLink}),
      ...(date && {date}),
      ...(entry.progress && {progress: entry.progress}),
      ...(minutes && {minutes}),
      ...(entry.episodes && {episodes: entry.episodes}),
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
  return {docs: [...created.values()].filter((doc) => !known.has(baseId(doc._id))), sessionIds, confirmed: [...confirmed]}
}
