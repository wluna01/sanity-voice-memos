/* global URL, console, process, structuredClone */
// Converts an export of the old studio into documents for this one.
//
//   node import/convert.mjs <export folder> <cleanup.json>
//
// Writes converted.ndjson into the export folder, next to the images it points to. It only reads
// and writes local files. Decisions about particular documents live in cleanup.json, which is
// private and never committed: this repository is public.
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const STARTING_CATEGORIES = new URL('../startingCategories.ndjson', import.meta.url)
const GROUP_TYPES = ['studio', 'network', 'university']
const CONVERTED_TYPES = ['session', 'media', 'creator', 'location', 'person']

const readLines = (file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line))

const reference = (id) => ({_type: 'reference', _ref: id})

/** Drops empty fields, so that nothing is stored as null or undefined. */
const compact = (document) =>
  Object.fromEntries(Object.entries(document).filter(([, value]) => value != null && value !== ''))

const splitName = (name) => {
  const words = name.trim().split(/\s+/)
  return words.length > 1
    ? {firstName: words.slice(0, -1).join(' '), lastName: words.at(-1)}
    : {firstName: words[0]}
}

const toBlocks = (text) =>
  text
    .split('\n')
    .filter((line) => line.trim())
    .map((line, index) => ({
      _type: 'block',
      _key: `b${index}`,
      style: 'normal',
      markDefs: [],
      children: [{_type: 'span', _key: `s${index}`, text: line, marks: []}],
    }))

/** The day something started, where the person was. The old studio stored when it ended. */
const startDay = (end, minutes, timeZone) =>
  new Date(new Date(end).getTime() - (minutes || 0) * 60_000).toLocaleDateString('en-CA', {
    timeZone,
  })

/** January 1 stood for "only the year is known" in the old studio. */
const releaseDate = (date) => {
  if (!date) return {}
  const [year, month, day] = date.split('-').map(Number)
  return month === 1 && day === 1 ? {year} : {year, month, day}
}

const isEmpty = (value) => value == null || value === '' || (Array.isArray(value) && !value.length)

const textOf = (value) =>
  value && typeof value === 'object' ? Object.values(value).map(textOf).join(' ') : String(value)

const nameOf = ({title, name, place}) => (title ?? name ?? place ?? '').trim()

/**
 * Leaves every trace of someone out: their record, activities named after them, and journal entries
 * that mention them. Other entries that do keep only the activity, date and minutes.
 * `allow` is for other people and works whose name also fits the pattern.
 */
function redactor({people = [], mention, allow} = {}) {
  const pattern = mention && new RegExp(mention, 'iu')
  const allowed = allow && new RegExp(allow, 'giu')
  return {
    isLeftOut: (id) => people.includes(id),
    mentions: (text) => {
      if (!text) return false
      if (people.some((id) => text.includes(id))) return true
      return !!pattern?.test(allowed ? text.replace(allowed, ' ') : text)
    },
  }
}

export function convert(documents, categories, cleanup = {}) {
  const {
    timeZone = 'America/Los_Angeles',
    merge = {}, // duplicate ID -> ID to keep
    creators = {}, // ID -> name fields, or a list of them to split one creator in two
    locations = {}, // ID -> fields to add
    newLocations = [], // whole documents
    places = {}, // ID of an activity used as a place -> location ID
    categoryOf = {}, // activity ID -> old type
    typeNames = {}, // misspelled old type -> old type
    redact, // {people: IDs, mention: pattern, allow: pattern}, see redactor()
    includeDrafts = false, // drafts never published, and unpublished edits
    notActivities = [], // activity IDs to leave out, because they became locations
    roles = {}, // activity ID -> role of its creator
  } = cleanup

  const {isLeftOut, mentions} = redactor(redact)
  const redacted = {people: 0, activities: 0, descriptions: 0, entries: 0, stripped: 0, journals: 0}
  const drafts = documents.filter(
    ({_id, _type}) => _id.startsWith('drafts.') && CONVERTED_TYPES.includes(_type),
  )
  const old = new Map()
  for (const document of documents) {
    if (!document._id.startsWith('drafts.') && CONVERTED_TYPES.includes(document._type)) {
      old.set(document._id, structuredClone(document))
    }
  }
  const published = new Set(old.keys())
  if (includeDrafts) {
    for (const draft of drafts) {
      const id = draft._id.slice(7)
      const filled = Object.fromEntries(
        Object.entries(draft).filter(([, value]) => !isEmpty(value)),
      )
      // An edit adds and corrects, but doesn't empty what was published.
      const document = {...old.get(id), ...structuredClone(filled), _id: id}
      document._createdAt = old.get(id)?._createdAt ?? draft._createdAt
      if (document._type === 'session' || nameOf(document)) old.set(id, document)
    }
  }
  const keep = (id) => merge[id] ?? id

  // The copy that is kept gets any field that only the duplicate has.
  for (const [duplicate, kept] of Object.entries(merge)) {
    if (!old.has(duplicate) || !old.has(kept)) throw new Error(`Can't merge ${duplicate}`)
    old.set(kept, {...old.get(duplicate), ...old.get(kept)})
  }

  const categoryById = new Map(categories.map((category) => [category._id, category]))
  const base = ({_id, _type, _createdAt, _updatedAt}) => ({_id, _type, _createdAt, _updatedAt})
  const ofType = (type) =>
    [...old.values()].filter(({_id, _type}) => _type === type && !(_id in merge))
  const result = [...newLocations]
  const counts = {
    emptySessions: 0,
    transcripts: 0,
    transcriptsWithMinutes: 0,
    transcriptsWithPeople: 0,
  }

  const creatorIds = new Map()
  for (const creator of ofType('creator')) {
    const decided = creators[creator._id]
    const names = decided
      ? [decided].flat()
      : [
          GROUP_TYPES.includes(creator.type)
            ? {kind: 'group', name: creator.name.trim()}
            : {kind: 'person', ...splitName(creator.name)},
        ]
    const ids = names.map((_, index) => (index ? `${creator._id}-${index + 1}` : creator._id))
    creatorIds.set(creator._id, ids)
    names.forEach((name, index) => result.push({...base(creator), _id: ids[index], ...name}))
  }

  for (const person of ofType('person')) {
    if (isLeftOut(person._id) || mentions(person.name)) redacted.people++
    else result.push({...base(person), ...splitName(person.name)})
  }

  for (const location of ofType('location')) {
    const {place, type: kind, city} = location
    result.push(compact({...base(location), place, kind, city, ...locations[location._id]}))
  }

  const leftOutActivities = new Set()
  for (const activity of ofType('media')) {
    if (notActivities.includes(activity._id)) continue
    if (mentions(activity.title)) {
      leftOutActivities.add(activity._id)
      redacted.activities++
      continue
    }
    if (mentions(activity.description)) {
      delete activity.description
      redacted.descriptions++
    }
    const type = categoryOf[activity._id] ?? typeNames[activity.type] ?? activity.type
    const category = categoryById.get(`category-${type}`)
    if (!category) throw new Error(`Activity ${activity._id} has no category (old type: ${type})`)

    const creator = activity.creator && old.get(keep(activity.creator._ref))
    const role = () => {
      if (roles[activity._id]) return roles[activity._id]
      if (type === 'videogame' && creator.type === 'studio') return 'developer'
      if (!creator.type || creator.type === 'other') return category.madeBy ?? 'creator'
      return creator.type
    }
    const {asset, _sanityAsset} = activity.cover ?? {}
    result.push(
      compact({
        ...base(activity),
        title: activity.title.trim(),
        category: reference(category._id),
        ...releaseDate(activity.release_date),
        description: activity.description,
        cover: asset || _sanityAsset ? activity.cover : undefined,
        location: activity.location && reference(keep(activity.location._ref)),
        credits:
          creator &&
          creatorIds.get(creator._id).map((id, index) => ({
            _type: 'credit',
            _key: `credit${index}`,
            creator: reference(id),
            role: role(),
          })),
      }),
    )
  }

  for (const session of ofType('session')) {
    let notes = session.notes?.trim() ? session.notes : undefined
    let {location} = session
    const isPrivate = mentions(notes) || session.people?.some(({_ref}) => isLeftOut(_ref))
    if (session.media && leftOutActivities.has(keep(session.media._ref))) {
      redacted.entries++
      continue
    }
    if (isPrivate && !session.media) {
      redacted.journals++
      continue
    }
    if (isPrivate) {
      // Only what was done, when and for how long is kept.
      notes = undefined
      location = undefined
      session.people = []
      redacted.stripped++
    }
    const date = startDay(session.startedAt ?? session._createdAt, session.minutes, timeZone)

    if (!session.media) {
      if (!notes) {
        counts.emptySessions++
        continue
      }
      // Journal entries become transcripts, which always stay drafts.
      counts.transcripts++
      if (session.minutes) counts.transcriptsWithMinutes++
      if (session.people?.length) counts.transcriptsWithPeople++
      result.push({
        ...base(session),
        _id: `drafts.${session._id}`,
        _type: 'transcript',
        recordedOn: date,
        text: notes,
      })
      continue
    }

    const activityId = keep(session.media._ref)
    const people = [...new Map((session.people ?? []).map((person) => [keep(person._ref), person]))]
    const place = location?._ref
    result.push(
      compact({
        ...base(session),
        media: reference(activityId),
        date,
        minutes: session.minutes || undefined,
        thoughts: notes && toBlocks(notes),
        people: people.length
          ? people.map(([id, {_key}]) => ({_key, ...reference(id)}))
          : undefined,
        location: place && reference(places[place] ?? keep(place)),
      }),
    )
  }

  check(result, categories)
  const trace = result.find((document) => mentions(textOf(document)))
  if (trace) throw new Error(`${trace._id} still mentions what had to be left out`)
  return {
    documents: result,
    counts,
    redacted,
    drafts: {
      unpublished: drafts.filter(({_id}) => !published.has(_id.slice(7))).length,
      edits: drafts.filter(({_id}) => published.has(_id.slice(7))).length,
    },
  }
}

const REFERENCES = {
  'media.category': 'category',
  'media.location': 'location',
  'media.credits.creator': 'creator',
  'session.media': 'media',
  'session.people': 'person',
  'session.location': 'location',
}

/** Sanity refuses an import with broken links only after it has begun, so look for them first. */
function check(documents, categories) {
  const types = new Map(categories.map(({_id, _type}) => [_id, _type]))
  for (const {_id, _type} of documents) {
    if (types.has(_id)) throw new Error(`Two documents have the ID ${_id}`)
    types.set(_id, _type)
  }
  const visit = (value, path, id) => {
    if (Array.isArray(value)) value.forEach((item) => visit(item, path, id))
    else if (value && typeof value === 'object') {
      if (value._ref && types.get(value._ref) !== REFERENCES[path]) {
        throw new Error(
          `${id}: ${path} points to ${value._ref}, which is missing or the wrong type`,
        )
      }
      for (const [key, child] of Object.entries(value)) {
        // Links to images are only there in a raw export, and are not documents we convert.
        if (key !== 'asset') visit(child, `${path}.${key}`, id)
      }
    }
  }
  for (const document of documents) visit(document, document._type, document._id)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [folder, cleanupFile] = process.argv.slice(2)
  if (!folder || !cleanupFile) {
    console.error('Usage: node import/convert.mjs <export folder> <cleanup.json>')
    process.exit(1)
  }
  const cleanup = JSON.parse(readFileSync(cleanupFile, 'utf8'))
  const {documents, counts, redacted, drafts} = convert(
    readLines(join(folder, 'data.ndjson')),
    readLines(STARTING_CATEGORIES),
    cleanup,
  )
  const output = join(folder, 'converted.ndjson')
  writeFileSync(output, documents.map((document) => `${JSON.stringify(document)}\n`).join(''))

  const totals = {}
  for (const {_type} of documents) totals[_type] = (totals[_type] ?? 0) + 1
  console.table(totals)
  console.log(`${counts.transcripts} journal entries became draft transcripts.`)
  console.log(
    `  ${counts.transcriptsWithMinutes} lost their minutes, ${counts.transcriptsWithPeople} their people.`,
  )
  console.log(`${counts.emptySessions} sessions with no activity and no notes were left out.`)
  console.log(
    `Left out on request: ${redacted.people} people, ${redacted.activities} activities with ` +
      `${redacted.entries} entries, ${redacted.journals} journal entries and ` +
      `${redacted.descriptions} descriptions. ${redacted.stripped} entries kept no notes or people.`,
  )
  if (cleanup.includeDrafts) {
    console.log(
      `Included ${drafts.unpublished} drafts never published (if not empty) and ${drafts.edits} edits.`,
    )
  } else if (drafts.unpublished || drafts.edits) {
    console.log(
      `Not converted: ${drafts.unpublished} drafts never published and ${drafts.edits} unpublished edits. ` +
        'To include them, set includeDrafts in the cleanup file.',
    )
  }
  console.log(`Wrote ${output}`)
}
