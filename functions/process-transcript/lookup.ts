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
import {fullName} from './people'
import type {Raw} from './parse'
import {DETAILS} from './prompts'
import {sameText} from './text'
import type {Doc, Extracted, KnownCreator} from './types'
import {findWork, type Work} from './wikidata'

export const isConflict = (error: unknown) =>
  typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 409

export function ask(client: SanityClient, instruction: string, instructionParams: Record<string, string>) {
  return client.agent.action.prompt({instruction, instructionParams, format: 'json', temperature: 0})
}

/** Tried in this order, each at most once, so a gap that can't be filled never causes a loop. */
const SOURCES: {name: string; find: (client: SanityClient, targets: Target[], known: Known) => Promise<unknown>}[] =
  [
    {
      name: 'AI',
      // One request covers everything, however many activities and places there are.
      find: (client, targets, known) => ask(client, DETAILS, {items: describeItems(targets, known.categories)}),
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
) {
  const found: Raw[] = []
  let asked = 0
  for (const [index, {doc}] of targets.entries()) {
    const category = categoryOf(doc, known.categories)
    if (doc._type !== 'media' || !category?.madeBy || !knows.some((field) => isEmpty(doc[field]))) continue
    const request = find({
      title: String(doc.title),
      role: category.madeBy.trim().toLowerCase(),
      episodes: category.sittings === 'episodes',
      ...(typeof doc.year === 'number' && {year: doc.year}),
    })
    if (!request) continue
    try {
      const work = await request
      if (work) found.push({...work, n: index + 1, identified: true})
    } catch (error) {
      // Being turned away once means the rest would be too. Keep what was already found.
      if (!found.length) throw error
      break
    }
    if (++asked === MOST_WORKS) break
  }
  return {items: found}
}

interface LookedUp {
  /** Per target ID: the values found, where each came from, and what to say about the rest. */
  results: Map<string, {values: Values; filledIn: string[]; lookupNote?: string}>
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
    if (++asked > MOST_WORKS) break
    try {
      const found = await findCover(client, doc, {
        role: category.madeBy.trim().toLowerCase(),
        episodes: category.sittings === 'episodes',
        makers: makersOf(doc, [...known.creators, ...(created as KnownCreator[])]),
      })
      if (!found) continue
      const result = results.get(doc._id)!
      result.values.cover = found.cover
      result.filledIn.push(...labelsFor({cover: found.cover}, found.from))
    } catch (error) {
      // Nothing else depends on a cover.
      console.error('Cover failed:', error instanceof Error ? error.message : error)
    }
  }
}

/** Works through the sources, asking each only for what is still empty. */
async function lookUp(client: SanityClient, targets: Target[], known: Known): Promise<LookedUp> {
  const created = new Map<string, Doc>()
  const failed: string[] = []
  const results: LookedUp['results'] = new Map(
    targets.map(({doc}) => [doc._id, {values: {}, filledIn: []}]),
  )
  const soFar = () =>
    targets.map(({doc, clues}) => ({clues, doc: {...doc, ...results.get(doc._id)!.values} as Doc}))

  for (const {name, find} of SOURCES) {
    const open = soFar().filter(({doc}) => wanted(doc, known.categories).length)
    if (!open.length) break
    try {
      const found = readDetails(await find(client, open, known), open, known, name)
      for (const [id, values] of found.values) {
        const result = results.get(id)!
        Object.assign(result.values, values)
        result.filledIn.push(...labelsFor(values, name))
      }
      for (const doc of found.created) if (!created.has(doc._id)) created.set(doc._id, doc)
    } catch (error) {
      // One source being down is no reason to lose what the others know.
      console.error(`${name} failed:`, error instanceof Error ? error.message : error)
      failed.push(name)
    }
  }

  await addCovers(client, soFar(), known, [...created.values()], results)

  for (const {doc} of soFar()) {
    const open = stillOpen(doc, known.categories)
    if (!open.length) continue
    results.get(doc._id)!.lookupNote =
      `Not found: ${open.join(', ')}.` +
      (failed.length ? ` ${failed.join(' and ')} could not be reached, so it may help to try again.` : '')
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
      const {values, filledIn, lookupNote} = results.get(doc._id)!
      const changes = {...values, ...(filledIn.length && {filledIn}), ...(lookupNote && {lookupNote})}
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
  "locations": *[_type == "location"]{_id, place, city}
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
  const places = collapse(known.locations)
    .filter(({_id}) => place.includes(`"${_id}"`))
    .flatMap(({place: name, city}) => [name, city].filter(Boolean).join(', ') || [])
  return [...makersOf(doc, known.creators), ...places]
}

/** Answers the Fill in details button on an activity or place. Only empty fields are filled. */
export async function fillDetails(client: SanityClient, id: string): Promise<void> {
  // The button always works on a draft, so nothing published changes without you.
  if (!id.startsWith(DRAFT)) return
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
    const used = JSON.stringify(values)
    const transaction = client.transaction()
    for (const doc of created) if (used.includes(baseId(doc._id))) transaction.createIfNotExists(doc)
    transaction.patch(id, (patch) =>
      patch.set({
        ...values,
        ...(kept.length && {filledIn: [...new Set([...before, ...kept])]}),
        ...(result.lookupNote && {lookupNote: result.lookupNote}),
        lookup: 'done',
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
