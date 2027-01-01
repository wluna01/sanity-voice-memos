import {DRAFT, baseId, collapse, link, makeId} from './documents'
import {isObject, items, list, positive, text, type Raw} from './parse'
import {areaLinker, cityOf, describePlace, placeKind} from './places'
import {normalize, sameText, withoutAccents} from './text'
import type {Doc, KnownCategory, KnownCreator, KnownLocation} from './types'

/** Shown on the activity or place with where each fact came from. */
const LABELS = {
  year: 'year released',
  month: 'month released',
  day: 'day released',
  credits: 'made by',
  runtimeMinutes: 'runtime',
  typicalMinutes: 'typical minutes',
  location: 'location',
  kind: 'kind of place',
  within: 'located in',
  country: 'country',
  coordinates: 'coordinates',
  cover: 'cover',
}
type Field = keyof typeof LABELS
const FIELDS = Object.keys(LABELS) as Field[]

/** An activity or location to fill in. */
export interface Target {
  doc: Doc
  clues: string[]
}

export interface Known {
  categories: KnownCategory[]
  creators: KnownCreator[]
  locations: KnownLocation[]
}

export type Values = Partial<Record<Field, unknown>>

export interface Found {
  /** Per target ID, the values for fields that were empty. */
  values: Map<string, Values>
  /** Creators and locations that didn't exist yet. */
  created: Doc[]
}

export const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)

export function categoryOf(doc: Doc, categories: KnownCategory[]) {
  const ref = isObject(doc.category) ? doc.category._ref : undefined
  return collapse(categories).find((category) => category._id === ref)
}

/** Only a city has its own country. Everything in a city gets it from there. */
const whereField = (doc: Doc) =>
  doc.kind === 'city' || (isEmpty(doc.within) && !isEmpty(doc.country)) ? 'country' : 'within'

const openPlaceFields = (doc: Doc) =>
  (['kind', whereField(doc), 'coordinates'] as const).filter((field) => isEmpty(doc[field]))

/** The questions worth asking about a document, following the same rules the form uses to show fields. */
export function wanted(doc: Doc, categories: KnownCategory[]): string[] {
  if (doc._type === 'location') {
    if (doc.kind === 'home') return []
    return openPlaceFields(doc).length ? ['place'] : []
  }
  const category = categoryOf(doc, categories)
  if (!category) return []
  const {madeBy, sittings = 'one'} = category
  return [
    madeBy && ['year', 'month', 'day'].some((field) => isEmpty(doc[field])) && 'released',
    madeBy && isEmpty(doc.credits) && 'credits',
    (sittings === 'episodes' || (sittings === 'one' && madeBy)) && isEmpty(doc.runtimeMinutes) && 'runtimeMinutes',
    sittings !== 'one' && isEmpty(doc.typicalMinutes) && 'typicalMinutes',
    !madeBy && isEmpty(doc.location) && 'place',
  ].filter((key) => typeof key === 'string')
}

/** The list of items given to the AI. */
export function describeItems(targets: Target[], categories: KnownCategory[], locations: KnownLocation[] = []): string {
  const places = collapse(locations)
  return targets
    .map(({doc, clues}, index) => {
      const category = categoryOf(doc, categories)
      const known = places.find(({_id}) => _id === baseId(doc._id))
      const where = known ? describePlace({...known, place: undefined}, places) : doc.city
      return JSON.stringify({
        n: index + 1,
        name: doc.title ?? doc.place,
        category: category?.name ?? 'Place',
        ...(category?.madeBy && {role: category.madeBy}),
        ...(doc.year ? {year: doc.year} : {}),
        ...(where ? {where} : {}),
        ...(doc.country ? {country: doc.country} : {}),
        ...(clues.length && {clues}),
        wanted: wanted(doc, categories),
      })
    })
    .join('\n')
}

const within = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && value >= min && value <= max ? value : null
const whole = (value: unknown, min: number, max: number) =>
  Number.isInteger(value) ? within(value, min, max) : null

function releaseDate(raw: unknown, doc: Doc) {
  if (!isObject(raw)) return {}
  const year = whole(raw.year, 1, 2200)
  // A year already filled in by hand wins, and the rest of another date must not be mixed with it.
  if (!year || (!isEmpty(doc.year) && doc.year !== year)) return {}
  const month = whole(raw.month, 1, 12)
  if (!month || (!isEmpty(doc.month) && doc.month !== month)) return {year}
  const day = whole(raw.day, 1, new Date(Date.UTC(year, month, 0)).getUTCDate())
  return {year, month, ...(day && {day})}
}

function placeDetails(raw: unknown) {
  if (!isObject(raw)) return null
  const kind = placeKind(raw.kind)
  const lat = within(raw.lat, -90, 90)
  const lng = within(raw.lng, -180, 180)
  const city = kind === 'city' ? null : text(raw.city)
  const country = city ? null : text(raw.country)
  return {
    name: text(raw.name),
    city,
    // Nothing that says where someone lives.
    fields:
      kind === 'home'
        ? {kind}
        : {
            ...(kind && {kind}),
            ...(country && {country}),
            ...(lat !== null && lng !== null && (lat || lng) && {coordinates: {_type: 'geopoint', lat, lng}}),
          },
  }
}

/** Names compare without accents, since those are often dropped. */
const creatorKey = ({firstName, lastName, name, kind}: Omit<KnownCreator, '_id'>) =>
  withoutAccents((kind === 'group' ? name : [firstName, lastName].filter(Boolean).join(' ')) ?? '')

function parseCreator(raw: Raw): Omit<KnownCreator, '_id'> | null {
  const name = text(raw.name)
  const firstName = text(raw.firstName)
  const lastName = text(raw.lastName)
  if (raw.kind === 'group' || (!firstName && !lastName)) return name ? {kind: 'group', name} : null
  // The studio keeps a single name under first name.
  if (!firstName) return {kind: 'person', firstName: lastName!}
  return {kind: 'person', firstName, ...(lastName && {lastName})}
}

/** Turns the AI's answer into values for empty fields, linking creators and places that already exist. */
export function readDetails(answer: unknown, targets: Target[], known: Known, source: string): Found {
  const creators = collapse(known.creators)
  const locations = collapse(known.locations)
  const created = new Map<string, Doc>()
  const values: Found['values'] = new Map()

  const linkCreator = (creator: Omit<KnownCreator, '_id'>) => {
    const key = creatorKey(creator)
    const match = creators.find((doc) => creatorKey(doc) === key)
    if (match) return link('creator', match._id, match.published)
    const id = makeId('creator', key)
    if (!created.has(id)) created.set(id, {_id: DRAFT + id, _type: 'creator', ...creator})
    return link('creator', id, false)
  }

  // A city named in the same memo has no kind yet, but the answer may hold it.
  const areas = new Map(locations.map((location) => [location._id, location]))
  for (const raw of items(answer, 'items')) {
    const doc = targets[Number(raw.n) - 1]?.doc
    if (doc?._type !== 'location' || raw.identified !== true || !isObject(raw.place)) continue
    const _id = baseId(doc._id)
    const known = areas.get(_id) ?? {_id, place: String(doc.place), published: false}
    areas.set(_id, {...known, kind: known.kind ?? placeKind(raw.place.kind)})
  }
  const areaFor = areaLinker(
    [...areas.values()],
    (doc) => {
      if (!created.has(doc._id)) created.set(doc._id, doc)
    },
    source,
  )

  const linkPlace = (doc: Doc, raw: unknown) => {
    const place = placeDetails(raw)
    if (!place || place.fields.kind === 'home') return undefined
    const {city} = place
    const name = place.name ?? String(doc.title)
    const sameName = locations.filter((location) => sameText(location.place, name))
    // The same name in another city is another place.
    const match = sameName.find((location) => {
      const known = cityOf(location, locations)
      return !known || !city || sameText(known, city)
    })
    if (match) return link('location', match._id, match.published)
    const id = makeId('location', normalize(name), ...(sameName.length ? [normalize(city!)] : []))
    const alsoNew = targets.some((target) => baseId(target.doc._id) === id)
    if (!alsoNew && !created.has(id)) {
      const within = areaFor(raw as Raw, {name, kind: place.fields.kind})
      const fields = {...place.fields, ...(within && {within})}
      const filledIn = labelsFor(fields, source)
      created.set(id, {
        _id: DRAFT + id,
        _type: 'location',
        place: name,
        ...fields,
        ...(filledIn.length && {filledIn}),
      })
    }
    return link('location', id, false)
  }

  for (const raw of items(answer, 'items')) {
    const target = targets[Number(raw.n) - 1]
    if (!target || raw.identified !== true) continue
    const {doc} = target
    const asked = wanted(doc, known.categories)
    const role = categoryOf(doc, known.categories)?.madeBy
    let found: Values
    if (doc._type === 'location') {
      const fields = placeDetails(raw.place)?.fields ?? {}
      // What you chose counts for more than what the AI makes of it.
      const kind = placeKind(doc.kind) ?? fields.kind
      const within =
        kind !== 'home' && isEmpty(doc.within) && isObject(raw.place)
          ? areaFor(raw.place, {name: String(doc.place), kind})
          : undefined
      found = {...fields, ...(within && {within})}
    } else {
      const credits = list(raw.credits)
        .filter(isObject)
        .slice(0, 4)
        .flatMap((credit) => {
          const creator = asked.includes('credits') ? parseCreator(credit) : null
          if (!creator) return []
          const ref = linkCreator(creator)
          return [{_key: ref._ref, _type: 'credit', creator: ref, role: text(credit.role) ?? role}]
        })
      found = {
        ...(asked.includes('released') && releaseDate(raw.released, doc)),
        credits: [...new Map(credits.map((credit) => [credit._key, credit])).values()],
        ...(asked.includes('runtimeMinutes') && {runtimeMinutes: positive(raw.runtimeMinutes)}),
        ...(asked.includes('typicalMinutes') && {typicalMinutes: positive(raw.typicalMinutes)}),
        ...(asked.includes('place') && {location: linkPlace(doc, raw.place)}),
      }
    }
    values.set(doc._id, onlyMissing(doc, found))
  }
  return {values, created: [...created.values()]}
}

/** Leaves out anything the document already has, so nothing you wrote is replaced. */
export function onlyMissing(doc: Doc, found: Values): Values {
  // The month and day belong to the year they were found with.
  const otherDate = !isEmpty(doc.year) && !isEmpty(found.year) && doc.year !== found.year
  return Object.fromEntries(
    Object.entries(found).filter(
      ([field, value]) =>
        !isEmpty(value) && isEmpty(doc[field]) && !(otherDate && (field === 'month' || field === 'day')),
    ),
  )
}

export const labelsFor = (values: object, source: string) =>
  FIELDS.filter((field) => field in values).map((field) => `${LABELS[field]} (${source})`)

/** The labels that belong to these values. */
export const labelsIn = (labels: string[], values: object) =>
  labels.filter((label) => FIELDS.some((field) => field in values && label.startsWith(`${LABELS[field]} (`)))

/** Only books and shows have a source of covers whose terms allow keeping a copy. */
export const hasCovers = ({madeBy, sittings}: KnownCategory) =>
  madeBy === 'author' || (madeBy === 'creator' && sittings === 'episodes')

/** What is still empty after every source has been tried, in words. */
export function stillOpen(doc: Doc, categories: KnownCategory[]): string[] {
  const asked = wanted(doc, categories)
  if (doc._type === 'location') {
    return doc.kind === 'home'
      ? []
      : openPlaceFields(doc).map((field) => LABELS[field])
  }
  const fields: Record<string, Field> = {
    released: 'year',
    credits: 'credits',
    runtimeMinutes: 'runtimeMinutes',
    typicalMinutes: 'typicalMinutes',
    place: 'location',
  }
  const open: string[] = asked.map((question) =>
    // Asked for with a year present, it is only the rest of the date that is missing.
    question === 'released' && !isEmpty(doc.year) ? 'full release date' : LABELS[fields[question]],
  )
  const category = categoryOf(doc, categories)
  if (category && hasCovers(category) && isEmpty(doc.cover)) open.push(LABELS.cover)
  return open
}
