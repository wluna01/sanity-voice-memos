/* global URL, console, process */
// Looks for converted documents that the studio already has, so that the import doesn't add them
// a second time.
//
//   node import/match.mjs <export folder of the old studio> <export folder of this dataset>
//
// Writes two files next to converted.ndjson, and changes nothing in Sanity:
//   to-import.ndjson  the converted documents, without the matches, pointing to the existing ones
//   fill.json         details the existing documents might lack, for fill.ts
//
// Certain matches are used as they are. For each uncertain one, decisions.json in the same folder
// must say which it is: {"<old ID>": "<existing ID>"} or {"<old ID>": "separate"}.
import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const MATCHED_TYPES = ['category', 'media', 'creator', 'person', 'location']
const FILLED_FIELDS = {
  media: ['year', 'month', 'day', 'description', 'cover', 'location', 'credits'],
  location: ['kind', 'city'],
}

const readLines = (file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line))

const baseId = (id) => id.replace(/^(drafts|versions\.[^.]+)\./, '')

export const nameOf = ({_type, kind, name, firstName, lastName, title, place}) => {
  if (_type === 'creator' && kind === 'group') return name ?? ''
  return title ?? place ?? name ?? [firstName, lastName].filter(Boolean).join(' ')
}

const wordsOf = (text) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’.]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .filter((word, index, all) => !(index === 0 && word === 'the' && all.length > 1))

const ROMAN = {i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10}
/** Part 1 and part 2 are spelled almost alike, but are never the same thing. */
const numbersOf = (words) =>
  words
    .map((word, index) => (/^\d+$/.test(word) ? Number(word) : index > 0 ? ROMAN[word] : undefined))
    .filter((number) => number !== undefined)
    .join()

const distance = (a, b) => {
  let row = Array.from({length: b.length + 1}, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    row = next
  }
  return row[b.length]
}

/** 'same', 'close' (worth asking about) or null. */
export function compareNames(a, b) {
  const [first, second] = [wordsOf(a), wordsOf(b)]
  const [x, y] = [first.join(' '), second.join(' ')]
  if (!x || !y) return null
  if (x === y) return 'same'

  // One is the start of the other, such as a title with and without its subtitle.
  const [short, long] = first.length < second.length ? [x, y] : [y, x]
  if (long.startsWith(`${short} `)) return 'close'
  if (numbersOf(first) !== numbersOf(second)) return null
  return 1 - distance(x, y) / Math.max(x.length, y.length) >= 0.8 ? 'close' : null
}

/** Why two documents with the same name may still be different things, or null. */
function conflict(old, existing) {
  if (old._type === 'media') {
    if (old.category?._ref !== existing.category?._ref) return 'different category'
    if (old.year && existing.year && old.year !== existing.year) return 'different year'
  }
  if (old._type === 'creator' && old.kind !== existing.kind) return 'person or group'
  if (old._type === 'location') {
    if (old.kind && existing.kind && old.kind !== existing.kind) return 'different kind of place'
    if (old.city && existing.city && compareNames(old.city, existing.city) !== 'same') {
      return 'different city'
    }
  }
  return null
}

export function match(converted, startingCategories, existingDocuments, decisions = {}) {
  // A document and its draft count as one. The draft has the latest name.
  const existing = new Map()
  for (const document of existingDocuments) {
    if (!MATCHED_TYPES.includes(document._type)) continue
    const id = baseId(document._id)
    const entry = existing.get(id) ?? {id, published: false, document}
    if (document._id === id) entry.published = true
    else entry.document = document
    existing.set(id, entry)
  }

  const documents = [...startingCategories.filter(({_id}) => !existing.has(_id)), ...converted]
  const same = new Map() // old ID -> existing ID
  const matches = []
  const uncertain = []
  for (const old of documents) {
    if (!MATCHED_TYPES.includes(old._type)) continue
    if (existing.has(old._id)) throw new Error(`${old._id} is already there. Was this imported?`)

    const candidates = []
    for (const {id, document} of existing.values()) {
      if (document._type !== old._type) continue
      const likeness = compareNames(nameOf(old), nameOf(document))
      if (!likeness) continue
      const why = likeness === 'close' ? 'similar name' : conflict(old, document)
      candidates.push({id, name: nameOf(document), why})
    }
    if (!candidates.length) continue

    const entry = {id: old._id, type: old._type, name: nameOf(old), candidates}
    const decision = decisions[old._id]
    const certain = candidates.filter(({why}) => !why)
    if (decision === 'separate') continue
    if (decision && !candidates.some(({id}) => id === decision)) {
      throw new Error(`decisions.json matches ${old._id} to ${decision}, which isn't a candidate`)
    }
    if (decision || certain.length === 1) {
      const id = decision ?? certain[0].id
      same.set(old._id, id)
      matches.push({...entry, existingId: id, existingName: nameOf(existing.get(id).document)})
    } else uncertain.push(entry)
  }

  const repoint = (value) => {
    if (Array.isArray(value)) return value.map(repoint)
    if (!value || typeof value !== 'object') return value
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        key === '_ref' ? (same.get(child) ?? child) : repoint(child),
      ]),
    )
  }

  const toImport = []
  const fill = []
  for (const document of documents.map(repoint)) {
    const id = same.get(document._id)
    if (!id) {
      toImport.push(document)
      continue
    }
    // Published entries can't point to something that exists only as a draft. Its published
    // version is made from the old document, and the draft stays as it is on top of it.
    if (!existing.get(id).published) toImport.push({...document, _id: id})
    const fields = Object.fromEntries(
      (FILLED_FIELDS[document._type] ?? [])
        .filter((field) => document[field] !== undefined)
        .map((field) => [field, document[field]]),
    )
    if (Object.keys(fields).length) fill.push({id, name: nameOf(document), fields})
  }
  const ids = new Set()
  for (const {_id} of toImport) {
    if (ids.has(_id)) throw new Error(`Two old documents match ${_id}, which has only a draft`)
    ids.add(_id)
  }
  return {toImport, fill, matches, uncertain}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [oldFolder, currentFolder] = process.argv.slice(2)
  if (!oldFolder || !currentFolder) {
    console.error('Usage: node import/match.mjs <old export folder> <current export folder>')
    process.exit(1)
  }
  const decisionsFile = join(oldFolder, 'decisions.json')
  const {toImport, fill, matches, uncertain} = match(
    readLines(join(oldFolder, 'converted.ndjson')),
    readLines(new URL('../startingCategories.ndjson', import.meta.url)),
    readLines(join(currentFolder, 'data.ndjson')),
    existsSync(decisionsFile) ? JSON.parse(readFileSync(decisionsFile, 'utf8')) : {},
  )

  console.log(`${matches.length} already there, so they won't be added again:`)
  for (const {type, name, existingName, existingId} of matches) {
    console.log(`  ${type}: ${name} = ${existingName} (${existingId})`)
  }
  console.log(`${uncertain.length} uncertain:`)
  for (const {type, id, name, candidates} of uncertain) {
    console.log(`  ${type}: ${name} (${id})`)
    for (const each of candidates)
      console.log(`    ? ${each.name} (${each.id}), ${each.why ?? 'same name'}`)
  }
  if (uncertain.length) {
    console.error(`Nothing was written. Decide each uncertain one in ${decisionsFile}.`)
    process.exit(1)
  }
  const lines = toImport.map((document) => `${JSON.stringify(document)}\n`).join('')
  writeFileSync(join(oldFolder, 'to-import.ndjson'), lines)
  writeFileSync(join(oldFolder, 'fill.json'), JSON.stringify(fill, null, 2))
  console.log(
    `${toImport.length} documents to import, ${fill.length} existing ones to check for gaps.`,
  )
}
