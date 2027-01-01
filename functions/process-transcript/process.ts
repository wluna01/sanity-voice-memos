import type {SanityClient} from '@sanity/client'
import {buildPlan, titleFrom, type Transcript} from './build'
import {parseEntries, parsePeople, parseStatedDate} from './parse'
import {describeCategories} from './categories'
import {collapse} from './documents'
import {
  basisOf,
  describeAnswers,
  findingsFrom,
  keepAnswers,
  loadReading,
  parseFindings,
  readingDate,
  saveReading,
  settledBy,
  withoutRejected,
  type Finding,
} from './findings'
import {addDetails, ask, isConflict} from './lookup'
import {describePeople} from './people'
import {EXTRACT} from './prompts'
import {withPublished} from './publish'
import type {Existing} from './types'

const EXISTING = `{
  "media": *[_type == "media"]{_id, title, "category": category._ref, runtimeMinutes},
  "categories": *[_type == "category"] | order(name asc){_id, name, sittings, madeBy},
  "people": *[_type == "person"]{_id, firstName, lastName, context, otherSpellings},
  "locations": *[_type == "location"]{_id, place, kind, country, "within": within._ref, city},
  "creators": *[_type == "creator"]{_id, kind, firstName, lastName, name},
  "sessions": *[_type == "session"]{_id, title, date, "media": media._ref}
}`

interface TranscriptDoc {
  _id: string
  _rev: string
  text?: string
  recordedOn?: string
  status?: string
  findings?: unknown
  reading?: string
}

/** The AI's answer about a memo, given what you have already checked. */
async function readMemo(
  client: SanityClient,
  memo: Transcript,
  existing: Existing,
  findings: Finding[],
  saved: string | undefined,
) {
  const weekday = new Date(`${memo.recordedOn}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  })
  return ask(client, EXTRACT, {
    recordedOn: `${weekday} ${memo.recordedOn}`,
    categories: describeCategories(collapse(existing.categories)),
    people: describePeople(collapse(existing.people)) || '(none)',
    checked: describeAnswers(findings, readingDate(saved) === memo.recordedOn),
    transcript: memo.text,
  })
}

/**
 * Works in two steps. "read" lists what the AI understood on the transcript and creates nothing. "ready"
 * creates the entries from that list, once you have checked it.
 */
export async function processTranscript(client: SanityClient, id: string): Promise<void> {
  const doc = await client.fetch<TranscriptDoc | null>(
    '*[_id == $id][0]{_id, _rev, text, recordedOn, status, findings, reading}',
    {id},
  )
  if (doc?.status !== 'read' && doc?.status !== 'ready') return
  const reading = doc.status === 'read'

  // Claim the transcript. If another run got there first the revision has changed, and this one stops.
  try {
    await client
      .patch(id)
      .ifRevisionId(doc._rev)
      .set({status: reading ? 'reading' : 'processing'})
      .unset(['error'])
      .commit()
  } catch (error) {
    if (isConflict(error)) return
    throw error
  }

  try {
    const {text, recordedOn} = doc
    if (!text?.trim()) throw new Error('Paste the transcript text first.')
    if (!recordedOn) throw new Error('Set the recording date first.')

    const existing = await client.fetch<Existing>(EXISTING)
    if (!existing.categories.length) {
      throw new Error('There are no categories yet. Run "npm run categories" in the studio folder first.')
    }
    const memo = {_id: id, text, recordedOn}
    const findings = parseFindings(doc.findings)
    await (reading ? listFindings : createEntries)(client, memo, existing, findings, doc.reading)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(message)
    await client
      .patch(id)
      .set({status: reading ? 'readError' : 'error', error: message})
      .commit()
  }
}

async function listFindings(
  client: SanityClient,
  memo: Transcript,
  existing: Existing,
  before: Finding[],
  saved: string | undefined,
) {
  const answer = await readMemo(client, memo, existing, before, saved)
  const found = findingsFrom(parseEntries(answer), parsePeople(answer), existing)
  if (!found.length) throw new Error('Nothing to record was found in this transcript.')
  const findings = keepAnswers(found, before)
  const statedDate = parseStatedDate(answer)
  await client
    .patch(memo._id)
    .unset(statedDate ? [] : ['statedDate'])
    .set({
      status: 'check',
      findings,
      ...(statedDate && {statedDate}),
      reading: saveReading(basisOf(memo.text, memo.recordedOn, findings), memo.recordedOn, answer, existing),
    })
    .commit()
  console.log(`Listed ${findings.length} things to check.`)
}

async function createEntries(
  client: SanityClient,
  memo: Transcript,
  existing: Existing,
  findings: Finding[],
  saved: string | undefined,
) {
  // What you checked is what gets created. The AI only reads the memo again if you corrected something.
  const basis = basisOf(memo.text, memo.recordedOn, findings)
  const kept = loadReading(saved, basis, existing)
  const answer = kept ?? (await readMemo(client, memo, existing, findings, saved))
  const {entries, mentioned} = withoutRejected(findings, parseEntries(answer), parsePeople(answer), existing)

  const plan = buildPlan({
    transcript: memo,
    entries,
    mentioned,
    existing,
    now: new Date().toISOString(),
    settled: settledBy(findings, existing),
  })
  const detailed = await addDetails(client, plan, entries, existing)
  // Only the entries wait for you, because they hold thoughts written by the AI.
  const {docs, replaced} = await withPublished(client, detailed, plan.confirmed)

  const transaction = client.transaction()
  for (const planned of docs) transaction.createIfNotExists(planned)
  for (const draft of replaced) transaction.delete(draft)
  const title = titleFrom(entries)
  transaction.patch(memo._id, (patch) =>
    // A title written by hand is kept.
    (title ? patch.setIfMissing({title}) : patch).set({
      status: 'done',
      processedAt: new Date().toISOString(),
      entries: plan.sessionIds.map((_ref) => ({_key: _ref, _type: 'reference', _ref, _weak: true})),
      ...(!kept && {reading: saveReading(basis, memo.recordedOn, answer, existing)}),
    }),
  )
  await transaction.commit()
  console.log(`Created ${docs.length} documents for ${plan.sessionIds.length} entries.`)
}
