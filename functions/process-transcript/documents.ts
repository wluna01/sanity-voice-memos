import {createHash} from 'node:crypto'

export const DRAFT = 'drafts.'
export const baseId = (id: string) => (id.startsWith(DRAFT) ? id.slice(DRAFT.length) : id)

// IDs are derived from the content, so running a transcript twice can't create the same thing twice.
export const makeId = (type: string, ...parts: (string | number | null)[]) =>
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

/** Drafts may only point at unpublished documents weakly; publishing makes the link strong. */
export const link = (type: string, id: string, published: boolean) => ({
  _type: 'reference',
  _ref: id,
  ...(published ? {} : {_weak: true, _strengthenOnPublish: {type}}),
})
