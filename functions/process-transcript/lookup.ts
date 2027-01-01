import type {SanityClient} from '@sanity/client'
import {NO_DURATION, type Plan} from './build'
import {findBook, findShow} from './catalogs'
import {findCover} from './covers'
import {
  categoryOf,
  describeItems,
  hasCovers,
  isEmpty,
  labelsFor,
  labelsIn,
  onlyMissing,
  readDetails,
  stillOpen,
  wanted,
  type Known,
  type Target,
  type Values,
} from './details'
import {DRAFT, baseId, collapse} from './documents'
import {resetPatience} from './http'
import {fullName} from './people'
import {isObject, list, type Raw} from './parse'
import {describeAreas, describePlace} from './places'
import {pendingRefs, withPublished} from './publish'
import {DETAILS} from './prompts'
import {sameText} from './text'
import type {Doc, Extracted, KnownCreator} from './types'
import {findWork, type Work} from './wikidata'

export const isConflict = (error: unknown) =>
  typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 409

export function ask(client: SanityClient, instruction: string, instructionParams: Record<string, string>) {
  return client.agent.action.prompt({instruction, instructionParams, format: 'json', temperature: 0})
}

interface Answer {
  answer: unknown
  /** IDs of the targets it was asked about but gave no answer for. That is not the same as "not found". */
  missed: string[]
}

/** Tried in this order, each at most once, so a gap that can't be filled never causes a loop. */
const SOURCES: {name: string; find: (client: SanityClient, targets: Target[], known: Known) => Promise<Answer>}[] =
  [
    {
      name: 'AI',
      // One request covers everything, however many activities and places there are.
      find: async (client, targets, known) => {
        const answer = await ask(client, DETAILS, {
          areas: describeAreas(known.locations),
          items: describeItems(targets, known.categories, known.locations),
        })
        const answered = new Set(
          list(isObject(answer) ? answer.items : [])
            .filter(isObject)
            .map(({n}) => Number(n)),
        )
        return {answer, missed: targets.flatMap(({doc}, index) => (answered.has(index + 1) ? [] : [doc._id]))}
      },
    },
    {
      name: 'Open Library',
      find: (_client, targets, known) =>
        oneByOne(targets, known, ['year', 'credits'], ({title, role}) => (isBook(role) ? findBook(title) : null)),
    },
    {
      name: 'TVmaze',
      find: (_client, targets, known) =>
        oneByOne(targets, known, ['year', 'month', 'runtimeMinutes'], ({title, episodes, role, year}) =>
          episodes && role === 'creator' ? findShow(title, year) : null,
        ),
    },
    {
      name: 'Wikidata',
      find: (_client, targets, known) =>
        oneByOne(targets, known, ['year', 'month', 'credits', 'runtimeMinutes'], findWork),
    },
  ]

const isBook = (role: string) => role === 'author'

/** The catalogs use no AI credits. The limit keeps a very long memo within the function's time. */
const MOST_WORKS = 12

/** Asks a catalog about each activity that has a maker and lacks one of the fields it knows. */
async function oneByOne(
  targets: Target[],
  known: Known,
  knows: string[],
  find: (work: Work) => Promise<Raw | null> | null,
): Promise<Answer> {
  const found: Raw[] = []
  const missed: string[] = []
  let asked = 0
  let busy = false
  for (const [index, {doc}] of targets.entries()) {
    const category = categoryOf(doc, known.categories)
    if (doc._type !== 'media' || !category?.madeBy || !knows.some((field) => isEmpty(doc[field]))) continue
    const work = {
      title: String(doc.title),
      role: category.madeBy.trim().toLowerCase(),
      episodes: category.sittings === 'episodes',
      ...(typeof doc.year === 'number' && {year: doc.year}),
    }
    // Turned away even after waiting, or enough for one run.
    if (busy || asked === MOST_WORKS) {
      missed.push(doc._id)
      continue
    }
    try {
      const request = find(work)
      if (!request) continue
      asked++
      const facts = await request
      if (facts) found.push({...facts, n: index + 1, identified: true})
    } catch (error) {
      console.error('Lookup failed:', error instanceof Error ? error.message : error)
      busy = true
      missed.push(doc._id)
    }
  }
  return {answer: {items: found}, missed}
}

interface LookedUp {
  /** Per target ID: the values found, where each came from, and what to say about the rest. */
  results: Map<string, {values: Values; filledIn: string[]; lookupNote?: string; failed: Set<string>}>
  created: Doc[]
}

/** Last, because the author or year found above is what makes sure of the right cover. */
async function addCovers(
  client: SanityClient,
  targets: Target[],
  known: Known,
  created: Doc[],
  results: LookedUp['results'],
) {
  let asked = 0
  for (const {doc} of targets) {
    const category = categoryOf(doc, known.categories)
    if (doc._type !== 'media' || !category?.madeBy || !hasCovers(category) || !isEmpty(doc.cover)) continue
    const result = results.get(doc._id)!
    const source = category.madeBy === 'author' ? 'Open Library' : 'TVmaze'
    if (++asked > MOST_WORKS) {
      result.failed.add(source)
      continue
    }
    try {
      const found = await findCover(client, doc, {
        role: category.madeBy.trim().toLowerCase(),
        episodes: category.sittings === 'episodes',
        makers: makersOf(doc, [...known.creators, ...(created as KnownCreator[])]),
      })
      if (!found) continue
      result.values.cover = found.cover
      result.filledIn.push(...labelsFor({cover: found.cover}, found.from))
    } catch (error) {
      result.failed.add(source)
      console.error('Cover failed:', error instanceof Error ? error.message : error)
    }
  }
}

/** Works through the sources, asking each only for what is still empty. */
async function lookUp(client: SanityClient, targets: Target[], known: Known): Promise<LookedUp> {
  const created = new Map<string, Doc>()
  resetPatience()
  const results: LookedUp['results'] = new Map(
    targets.map(({doc}) => [doc._id, {values: {}, filledIn: [], failed: new Set()}]),
  )
  const soFar = () =>
    targets.map(({doc, clues}) => ({clues, doc: {...doc, ...results.get(doc._id)!.values} as Doc}))

  for (const {name, find} of SOURCES) {
    const open = soFar().filter(({doc}) => wanted(doc, known.categories).length)
    if (!open.length) break
    try {
      const {answer, missed} = await find(client, open, known)
      for (const id of missed) results.get(id)!.failed.add(name)
      const found = readDetails(answer, open, known, name)
      for (const [id, values] of found.values) {
        const result = results.get(id)!
        Object.assign(result.values, values)
        result.filledIn.push(...labelsFor(values, name))
      }
      for (const doc of found.created) if (!created.has(doc._id)) created.set(doc._id, doc)
    } catch (error) {
      // One source being down is no reason to lose what the others know.
      console.error(`${name} failed:`, error instanceof Error ? error.message : error)
      for (const {doc} of open) results.get(doc._id)!.failed.add(name)
    }
  }

  await addCovers(client, soFar(), known, [...created.values()], results)

  for (const {doc} of soFar()) {
    const open = stillOpen(doc, known.categories)
    const result = results.get(doc._id)!
    const failed = [...result.failed]
    if (!open.length) result.failed.clear()
    else if (!failed.length) result.lookupNote = `Not found: ${open.join(', ')}.`
    else {
      result.lookupNote =
        `The lookup was cut short: no answer from ${failed.join(' or ')}. Still empty: ${open.join(', ')}. ` +
        'Choose “Fill in details” in the menu to try again.'
    }
  }
  return {results, created: [...created.values()]}
}

/** Fills in the new activities and places of a transcript before they are saved. */
export async function addDetails(
  client: SanityClient,
  plan: Plan,
  entries: Extracted[],
  known: Known,
): Promise<Doc[]> {
  // A category suggested in this same memo counts too.
  const categories = [...known.categories, ...plan.docs.filter((doc) => doc._type === 'category')]
  const context = {...known, categories}
  const targets = plan.docs
    .filter((doc) => wanted(doc, categories).length && ['media', 'location'].includes(doc._type))
    .map((doc) => ({
      doc,
      clues: entries.flatMap((entry) =>
        entry.clues && (sameText(entry.title, doc.title as string) || sameText(entry.location, doc.place as string))
          ? [entry.clues]
          : [],
      ),
    }))
  if (!targets.length) return plan.docs

  const {results, created} = await lookUp(client, targets, context)
  const filled = new Map(
    targets.map(({doc}) => {
      const {values, filledIn, lookupNote, failed} = results.get(doc._id)!
      const changes = {
        ...values,
        ...(filledIn.length && {filledIn}),
        ...(lookupNote && {lookupNote}),
        ...(failed.size && {lookup: 'error'}),
      }
      return [doc._id, {...doc, ...changes} as Doc]
    }),
  )
  const docs = plan.docs.map((doc) => filled.get(doc._id) ?? doc)
  return [
    ...docs.map((doc) => {
      const ref = (doc.media as {_ref?: string} | undefined)?._ref
      if (doc._type !== 'session' || !ref || !filled.get(DRAFT + ref)?.runtimeMinutes) return doc
      return {...doc, reviewReasons: (doc.reviewReasons as string[]).filter((reason) => reason !== NO_DURATION)}
    }),
    ...created,
  ]
}

const KNOWN = `{
  "categories": *[_type == "category"]{_id, name, sittings, madeBy},
  "creators": *[_type == "creator"]{_id, kind, firstName, lastName, name},
  "locations": *[_type == "location"]{_id, place, kind, country, "within": within._ref, city}
}`

function makersOf(doc: Doc, creators: KnownCreator[]): string[] {
  const linked = JSON.stringify(doc.credits ?? [])
  return collapse(creators)
    .filter(({_id}) => linked.includes(`"${_id}"`))
    .flatMap((creator) => (creator.kind === 'group' ? creator.name : fullName(creator)) || [])
}

/** Who made it and where it is, to help recognize an activity. */
function cluesIn(doc: Doc, known: Known): string[] {
  const place = JSON.stringify(doc.location ?? null)
  const locations = collapse(known.locations)
  const places = locations
    .filter(({_id}) => place.includes(`"${_id}"`))
    .flatMap((location) => describePlace(location, locations) || [])
  return [...makersOf(doc, known.creators), ...places]
}

/** Answers the Fill in details button on an activity or place, published or not. Only empty fields are filled. */
export async function fillDetails(client: SanityClient, id: string): Promise<void> {
  const read = () => client.fetch<Doc | null>('*[_id == $id][0]', {id})
  const doc = await read()
  if (doc?.lookup !== 'wanted') return

  try {
    await client.patch(id).ifRevisionId(doc._rev as string).set({lookup: 'running'}).unset(['lookupNote']).commit()
  } catch (error) {
    if (isConflict(error)) return
    throw error
  }

  try {
    const known = await client.fetch<Known>(KNOWN)
    const target = {doc, clues: cluesIn(doc, known)}
    const {results, created} = await lookUp(client, [target], known)
    const result = results.get(id)!

    // Read again, because you may have typed something in the meantime.
    const latest = await read()
    if (!latest) return
    const values = onlyMissing(latest, result.values)
    const kept = labelsIn(result.filledIn, values)
    const before = Array.isArray(latest.filledIn) ? (latest.filledIn as string[]) : []
    // Whoever made it has nothing of its own to review, so it is published right away.
    const refs = pendingRefs(values)
    // A new place can come with a new neighborhood, and that with a new city.
    const needed = new Set<Doc>()
    for (let next = refs; next.length; ) {
      const found = created.filter((doc) => next.includes(baseId(doc._id)) && !needed.has(doc))
      for (const doc of found) needed.add(doc)
      next = pendingRefs(found)
    }
    const linked = await withPublished(client, [...needed], refs)
    const transaction = client.transaction()
    for (const doc of linked.docs) transaction.createIfNotExists(doc)
    for (const draft of linked.replaced) transaction.delete(draft)
    transaction.patch(id, (patch) =>
      patch.set({
        ...(linked.firm(values) as Values),
        ...(kept.length && {filledIn: [...new Set([...before, ...kept])]}),
        ...(result.lookupNote && {lookupNote: result.lookupNote}),
        lookup: result.failed.size ? 'error' : 'done',
      }),
    )
    await transaction.commit()
    console.log(`Filled in ${Object.keys(values).length} details.`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(message)
    if (await read()) await client.patch(id).set({lookup: 'error', lookupNote: message}).commit()
  }
}
