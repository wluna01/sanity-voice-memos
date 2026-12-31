import type {SanityClient} from '@sanity/client'
import {buildPlan, collapse, titleFrom} from './build'
import {parseEntries, parsePeople} from './parse'
import {describeCategories} from './categories'
import {describePeople} from './people'
import {EXTRACT} from './prompts'
import type {Existing} from './types'

const EXISTING = `{
  "media": *[_type == "media"]{_id, title, "category": category._ref, runtimeMinutes},
  "categories": *[_type == "category"] | order(name asc){_id, name, "parent": parent._ref, sittings},
  "people": *[_type == "person"]{_id, firstName, lastName, context, otherSpellings},
  "locations": *[_type == "location"]{_id, place},
  "sessions": *[_type == "session"]{_id, title, date, "media": media._ref}
}`

interface TranscriptDoc {
  _id: string
  _rev: string
  text?: string
  recordedOn?: string
  status?: string
}

const isConflict = (error: unknown) =>
  typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 409

function ask(client: SanityClient, instruction: string, instructionParams: Record<string, string>) {
  return client.agent.action.prompt({instruction, instructionParams, format: 'json', temperature: 0})
}

export async function processTranscript(client: SanityClient, id: string): Promise<void> {
  const doc = await client.fetch<TranscriptDoc | null>(
    '*[_id == $id][0]{_id, _rev, text, recordedOn, status}',
    {id},
  )
  if (doc?.status !== 'ready') return

  // Claim the transcript. If another run got there first the revision has changed, and this one stops.
  try {
    await client.patch(id).ifRevisionId(doc._rev).set({status: 'processing'}).unset(['error']).commit()
  } catch (error) {
    if (isConflict(error)) return
    throw error
  }

  try {
    const {text, recordedOn} = doc
    if (!text?.trim()) throw new Error('Paste the transcript text first.')
    if (!recordedOn) throw new Error('Set the recording date first.')

    const existing = await client.fetch<Existing>(EXISTING)
    const categories = collapse(existing.categories)
    if (!categories.length) {
      throw new Error('There are no categories yet. Run "npm run categories" in the studio folder first.')
    }
    const weekday = new Date(`${recordedOn}T00:00:00Z`).toLocaleDateString('en-US', {
      weekday: 'long',
      timeZone: 'UTC',
    })
    const answer = await ask(client, EXTRACT, {
      recordedOn: `${weekday} ${recordedOn}`,
      categories: describeCategories(categories),
      people: describePeople(collapse(existing.people)) || '(none)',
      transcript: text,
    })
    const entries = parseEntries(answer)

    const plan = buildPlan({
      transcript: {_id: id, text, recordedOn},
      entries,
      mentioned: parsePeople(answer),
      existing,
      now: new Date().toISOString(),
    })

    const transaction = client.transaction()
    for (const planned of plan.docs) transaction.createIfNotExists(planned)
    const title = titleFrom(entries)
    transaction.patch(id, (patch) =>
      // A title written by hand is kept.
      (title ? patch.setIfMissing({title}) : patch).set({
        status: 'done',
        processedAt: new Date().toISOString(),
        entries: plan.sessionIds.map((_ref) => ({_key: _ref, _type: 'reference', _ref, _weak: true})),
      }),
    )
    await transaction.commit()
    console.log(`Created ${plan.docs.length} drafts for ${plan.sessionIds.length} entries.`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(message)
    await client.patch(id).set({status: 'error', error: message}).commit()
  }
}
