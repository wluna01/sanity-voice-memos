/**
 * Empties the studio so that the voice memo steps can be tried again from the start.
 * For testing only: never use it after the real import of the old data.
 *
 *     npm run reset
 */
import {createInterface} from 'node:readline/promises'

import {getCliClient} from 'sanity/cli'

const PROJECT = 'dkayagnk'
const DATASET = 'production'

/** Nothing here is older than the project itself, except what the import brings over. */
const PROJECT_STARTED = '2026-12-30T00:00:00Z'

/** In an order where nothing is deleted before the documents that point to it. */
const KINDS: [type: string, title: string][] = [
  ['session', 'Entries'],
  ['transcript', 'Transcripts'],
  ['media', 'Activities'],
  ['creator', 'Creators'],
  ['person', 'People'],
  ['location', 'Locations'],
  ['category', 'Categories suggested by the AI'],
  ['sanity.imageAsset', 'Uploaded covers'],
]

/** The AI's categories have a computed ID. Starting ones and ones made by hand do not. */
const BY_AI = /^category-[0-9a-f]{24}$/

interface Doc {
  _id: string
  _type: string
  _createdAt: string
  name?: string
}

/** The ID shared by the published document, its draft and any release version of it. */
const baseId = (id: string) => id.replace(/^(drafts|versions\.[^.]+)\./, '')

const countOf = (docs: Doc[]) => new Set(docs.map(({_id}) => baseId(_id))).size

const namesOf = (docs: Doc[]) => [...new Set(docs.map(({name}) => name ?? 'Untitled'))].join(', ')

async function reset() {
  const client = getCliClient({apiVersion: '2025-02-19'})
  const {projectId, dataset} = client.config()
  if (projectId !== PROJECT || dataset !== DATASET) {
    throw new Error(`This only works on ${PROJECT}/${DATASET}, not ${projectId}/${dataset}.`)
  }

  const found = await client.fetch<Doc[]>(
    `*[_type in $types && !(_type == "sanity.imageAsset" && count(*[references(^._id) && !(_type in $types)]) > 0)]
      {_id, _type, _createdAt, name}`,
    {types: KINDS.map(([type]) => type)},
    {perspective: 'raw'},
  )
  if (found.some((doc) => doc._type !== 'category' && doc._createdAt < PROJECT_STARTED)) {
    throw new Error('Your old data has been imported here, so nothing was deleted.')
  }

  const isKept = (doc: Doc) => doc._type === 'category' && !BY_AI.test(baseId(doc._id))
  const kept = found.filter(isKept)
  const going = KINDS.map(([type, title]) => ({
    type,
    title,
    docs: found.filter((doc) => doc._type === type && !isKept(doc)),
  }))
  const ids = going.flatMap(({docs}) => docs.map(({_id}) => _id))

  console.log(`\nFor testing only. Never use this after the real import of your old data.`)
  console.log(`\nWill be deleted from ${PROJECT}/${DATASET}, drafts included:`)
  for (const {type, title, docs} of going) {
    const names = type === 'category' && docs.length ? ` (${namesOf(docs)})` : ''
    console.log(`  ${String(countOf(docs)).padStart(4)}  ${title}${names}`)
  }
  console.log(
    `\nWill stay:\n  ${String(countOf(kept)).padStart(4)}  Categories${kept.length ? ` (${namesOf(kept)})` : ''}`,
  )

  if (!ids.length) {
    console.log('\nThere is nothing to delete.')
    return
  }

  const prompt = createInterface({input: process.stdin, output: process.stdout})
  const answer = await prompt.question('\nThis cannot be undone. Type yes to delete: ')
  prompt.close()
  if (answer.trim().toLowerCase() !== 'yes') {
    console.log('Nothing was deleted.')
    return
  }

  // One transaction, so either everything goes or nothing does.
  const transaction = client.transaction()
  for (const id of ids) transaction.delete(id)
  await transaction.commit({visibility: 'sync'})
  console.log('Done. The studio is ready for a new transcript.')
}

reset().catch((error: Error) => {
  console.error(`\n${error.message}`)
  process.exitCode = 1
})
