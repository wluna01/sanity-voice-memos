import type {SanityClient} from '@sanity/client'
import {DRAFT, baseId} from './documents'
import {isObject} from './parse'
import type {Doc} from './types'

/** In an order where nothing comes before what it links to. Entries are missing, because you publish those. */
const PUBLISHABLE = ['category', 'location', 'creator', 'person', 'media']

/** A city comes before its neighborhoods, and those before the places in them. */
const rank = ({_type, kind}: Doc) =>
  PUBLISHABLE.indexOf(_type) + (_type !== 'location' || kind === 'city' ? 0 : kind === 'neighborhood' ? 0.3 : 0.6)

const isComplete = (doc: Doc) => {
  if (doc._type === 'media') return !!doc.title && !!doc.category
  if (doc._type === 'category') return !!doc.name
  if (doc._type === 'location') return !!doc.place
  return doc.kind === 'group' ? !!doc.name : !!doc.firstName
}

/** IDs of the unpublished documents that this links to. */
export function pendingRefs(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(pendingRefs)
  if (!isObject(value)) return []
  if ('_strengthenOnPublish' in value && typeof value._ref === 'string') return [value._ref]
  return Object.values(value).flatMap(pendingRefs)
}

/**
 * Publishes the documents with the given IDs and everything they link to, so that only the entries are left to
 * publish by hand. Drafts from an earlier run are included. Nothing is written here.
 */
export async function withPublished(client: SanityClient, docs: Doc[], ids: string[]) {
  const planned = new Map(docs.map((doc) => [baseId(doc._id), doc]))
  const chosen = new Map<string, Doc>()
  const seen = new Set<string>()
  let next = ids
  while (next.length) {
    const open = [...new Set(next)].filter((id) => !seen.has(id))
    for (const id of open) seen.add(id)
    const missing = open.filter((id) => !planned.has(id)).map((id) => DRAFT + id)
    const earlier = missing.length ? await client.fetch<Doc[]>('*[_id in $ids]', {ids: missing}) : []
    const found = [...open.flatMap((id) => planned.get(id) ?? []), ...earlier].filter(
      (doc) => PUBLISHABLE.includes(doc._type) && isComplete(doc),
    )
    for (const doc of found) chosen.set(baseId(doc._id), doc)
    next = pendingRefs(found)
  }

  /** Links to what is now published become ordinary ones. */
  const firm = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(firm)
    if (!isObject(value)) return value
    if ('_strengthenOnPublish' in value && chosen.has(String(value._ref))) {
      const {_strengthenOnPublish, _weak, ...rest} = value
      return rest
    }
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, firm(child)]))
  }

  const published = [...chosen]
    .sort(([, a], [, b]) => rank(a) - rank(b))
    .map(([id, {_rev, _updatedAt, ...doc}]) => ({...(firm(doc) as Doc), _id: id}))
  return {
    docs: [
      ...published,
      ...[...planned].filter(([id]) => !chosen.has(id)).map(([, doc]) => firm(doc) as Doc),
    ],
    /** Drafts that a published document takes the place of. */
    replaced: [...chosen.keys()].filter((id) => !planned.has(id)).map((id) => DRAFT + id),
    firm,
  }
}
