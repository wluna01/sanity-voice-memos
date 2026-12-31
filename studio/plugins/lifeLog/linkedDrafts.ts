import type {SanityDocument} from 'sanity'

type PublishedDocument = {_id: string; _type: string; [field: string]: unknown}

const DRAFT = 'drafts.'

/** Types that may be published along with an entry. Transcripts are left out on purpose. */
const PUBLISHABLE = ['session', 'media', 'category', 'creator', 'person', 'location']

const REQUIRED: Record<string, string[]> = {
  session: ['date'],
  media: ['title', 'category'],
  category: ['name'],
  creator: ['firstName'],
  person: ['firstName'],
  location: ['place'],
}

/** IDs of the unpublished documents this one points at. Publishing it has to publish them too. */
export function pendingRefs(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(pendingRefs)
  if (typeof value !== 'object' || value === null) return []
  if ('_strengthenOnPublish' in value && '_ref' in value && typeof value._ref === 'string') {
    return [value._ref]
  }
  return Object.values(value).flatMap(pendingRefs)
}

function strengthen(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(strengthen)
  if (typeof value !== 'object' || value === null) return value
  const pending = '_strengthenOnPublish' in value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !(pending && (key === '_strengthenOnPublish' || key === '_weak')))
      .map(([key, child]) => [key, strengthen(child)]),
  )
}

/** Collects the draft and every draft it links to, with linked documents first. */
export async function collectDrafts(
  id: string,
  fetchDraft: (draftId: string) => Promise<SanityDocument | null | undefined>,
): Promise<SanityDocument[]> {
  const seen = new Set<string>()
  const found: SanityDocument[] = []
  const visit = async (publishedId: string) => {
    if (seen.has(publishedId)) return
    seen.add(publishedId)
    const draft = await fetchDraft(DRAFT + publishedId)
    if (!draft) return
    for (const ref of pendingRefs(draft)) await visit(ref)
    found.push(draft)
  }
  await visit(id)
  return found
}

/** The published version of a draft, without the notes that only matter during review. */
export function toPublished(draft: SanityDocument): PublishedDocument {
  if (!PUBLISHABLE.includes(draft._type)) throw new Error(`A ${draft._type} can't be published.`)
  const isGroup = draft._type === 'creator' && draft.kind === 'group'
  const required = isGroup ? ['name'] : REQUIRED[draft._type]
  const missing = required.filter((field) => !draft[field])
  if (draft._type === 'session' && !draft.media && !draft.title) missing.push('activity')
  if (missing.length) throw new Error(`The ${draft._type} is missing: ${missing.join(', ')}.`)
  const {_rev, _updatedAt, reviewReasons, lookup, lookupNote, ...rest} = draft
  return {
    ...(strengthen(rest) as typeof rest),
    _id: draft._id.slice(DRAFT.length),
  }
}
