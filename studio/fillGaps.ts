/**
 * Fills in the empty release dates, makers and lengths of activities brought over from the old studio.
 * Nothing that already has a value is changed, and nothing is ever deleted.
 *
 *     npm run fill-gaps -- plan pilot id1 id2    looks up these activities and writes private/pilot.json
 *     npm run fill-gaps -- plan rest --all       the same for every imported activity with gaps
 *     npm run fill-gaps -- apply pilot           saves what the plan says
 *
 * A plan only reads. It costs one AI credit per ten activities.
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import path from 'node:path'

import {getCliClient} from 'sanity/cli'

import {labelsIn, onlyMissing, wanted, type Known, type Values} from '../functions/process-transcript/details'
import {KNOWN, cluesIn, lookUp} from '../functions/process-transcript/lookup'
import {pendingRefs, withPublished} from '../functions/process-transcript/publish'
import type {Doc} from '../functions/process-transcript/types'

const PROJECT = 'dkayagnk'
const DATASET = 'production'

/** Everything from the old studio is older than this project. */
const PROJECT_STARTED = '2026-12-30T00:00:00Z'

/** A concert, a course or a channel has no single release date or length, and places are a separate job. */
const CATEGORIES = ['videogame', 'movie', 'book', 'show', 'play', 'boardgame'].map((name) => `category-${name}`)

/** Small enough for a complete answer, and under the number of works a catalog is asked about per run. */
const BATCH = 10

interface Change {
  _id: string
  title: string
  values: Values
  filledIn: string[]
  failed: string[]
}
interface Plan {
  requests: number
  skipped: string[]
  creators: Doc[]
  changes: Change[]
}

const client = getCliClient({apiVersion: 'vX'}).withConfig({useCdn: false, perspective: 'raw'})
const fileFor = (name: string) => path.join(process.cwd(), 'private', `${name}.json`)

async function plan(name: string, ids: string[]) {
  const file = fileFor(name)
  if (existsSync(file)) throw new Error(`${file} is already there. Pick another name.`)
  const known = await client.fetch<Known>(KNOWN)
  const found = await client.fetch<Doc[]>(
    `*[_type == "media" && !(_id in path("drafts.**")) && _createdAt < $started && category._ref in $categories
      && ($all || _id in $ids)] | order(title asc)`,
    {started: PROJECT_STARTED, categories: CATEGORIES, all: ids.includes('--all'), ids},
  )
  // Publishing an open draft would undo what is filled in underneath it.
  const drafts = new Set(
    await client.fetch<string[]>('*[_type == "media" && _id in path("drafts.**")]._id', {}),
  )
  const isOpen = (doc: Doc) => drafts.has(`drafts.${doc._id}`)
  const docs = found.filter((doc) => !isOpen(doc) && wanted(doc, known.categories).length)

  const result: Plan = {requests: 0, skipped: found.filter(isOpen).map((doc) => String(doc.title)), creators: [], changes: []}
  const save = () => {
    mkdirSync(path.dirname(file), {recursive: true})
    writeFileSync(file, JSON.stringify(result, null, 2))
  }
  for (let start = 0; start < docs.length; start += BATCH) {
    const targets = docs.slice(start, start + BATCH).map((doc) => ({doc, clues: cluesIn(doc, known)}))
    const {results, created} = await lookUp(client, targets, known, {covers: false})
    result.requests++
    for (const {doc} of targets) {
      const {values, filledIn, failed} = results.get(doc._id)!
      const refs = pendingRefs(values)
      const linked = await withPublished(
        client,
        created.filter(({_id}) => refs.includes(_id.replace('drafts.', ''))),
        refs,
      )
      // A maker that is still a draft of yours is left for you to publish.
      if (linked.replaced.length) delete values.credits
      else {
        for (const creator of linked.docs) {
          if (!result.creators.some(({_id}) => _id === creator._id)) result.creators.push(creator)
        }
      }
      const firm = linked.firm(values) as Values
      result.changes.push({
        _id: doc._id,
        title: String(doc.title),
        values: firm,
        filledIn: labelsIn(filledIn, firm),
        failed: [...failed],
      })
    }
    save()
    console.log(`${Math.min(start + BATCH, docs.length)} of ${docs.length} looked up`)
  }
  console.log(`AI requests: ${result.requests}. Plan: ${file}`)
}

async function apply(name: string) {
  const {creators, changes} = JSON.parse(readFileSync(fileFor(name), 'utf8')) as Plan
  let saved = 0
  for (const change of changes) {
    const latest = await client.getDocument<Doc>(change._id)
    if (!latest || (await client.getDocument(`drafts.${change._id}`))) {
      console.log(`Skipped, because it was deleted or is being edited: ${change.title}`)
      continue
    }
    const values = onlyMissing(latest, change.values)
    if (!Object.keys(values).length) continue
    const before = Array.isArray(latest.filledIn) ? (latest.filledIn as string[]) : []
    const transaction = client.transaction()
    const linked = JSON.stringify(values.credits ?? [])
    for (const creator of creators) {
      if (linked.includes(`"${creator._id}"`)) transaction.createIfNotExists(creator)
    }
    transaction.patch(change._id, (patch) =>
      patch
        .ifRevisionId(latest._rev as string)
        .set({...values, filledIn: [...new Set([...before, ...labelsIn(change.filledIn, values)])]}),
    )
    await transaction.commit()
    saved++
  }
  console.log(`Saved ${saved} of ${changes.length} activities.`)
}

async function run() {
  const {projectId, dataset} = client.config()
  if (projectId !== PROJECT || dataset !== DATASET) {
    throw new Error(`This only works on ${PROJECT}/${DATASET}, not ${projectId}/${dataset}.`)
  }
  const [command, name, ...ids] = process.argv.slice(2).filter((word) => word !== '--')
  if (command === 'plan' && name && ids.length) return plan(name, ids)
  if (command === 'apply' && name) return apply(name)
  throw new Error('Use: plan <name> <ids or --all>, or apply <name>.')
}

run().catch((error: Error) => {
  console.error(`\n${error.message}`)
  process.exitCode = 1
})
