// Run with `npm test` in the top folder. All names here are made up.
import assert from 'node:assert/strict'
import {test} from 'vitest'
import {compareNames, match} from './match.mjs'
import {missingFields} from './missingFields.mjs'

const link = (_ref) => ({_type: 'reference', _ref})
const film = (id, title, more) => ({
  _id: id,
  _type: 'media',
  title,
  category: link('category-movie'),
  ...more,
})
const entry = {_id: 's', _type: 'session', media: link('old')}
const categories = [{_id: 'category-movie', _type: 'category', name: 'Film'}]
const byId = (documents) => Object.fromEntries(documents.map((each) => [each._id, each]))

test('names match despite accents, punctuation and a leading "the"', () => {
  assert.equal(compareNames('The Café & Bar', 'Cafe and bar'), 'same')
  assert.equal(compareNames('Robert Bolano', 'Roberto Bolaño'), 'close')
  assert.equal(compareNames('Example Saga', 'Example Saga, Volume 1'), 'close')
  assert.equal(compareNames('Example Saga 1', 'Example Saga 2'), null)
  assert.equal(compareNames('Example Saga IV', 'Example Saga VI'), null)
  assert.equal(compareNames('One Film', 'Another Thing'), null)
})

test('entries point to what is already there, which is not added again', () => {
  const {toImport, fill, matches} = match(
    [film('old', 'A Film', {year: 1999}), entry],
    categories,
    [...categories, film('new', 'The a film')],
  )
  assert.equal(matches.length, 1)
  assert.deepEqual(Object.keys(byId(toImport)), ['s'])
  assert.equal(byId(toImport).s.media._ref, 'new')
  assert.deepEqual(fill, [{id: 'new', name: 'A Film', fields: {year: 1999}}])
})

test('something that is only a draft gets a published version under its own ID', () => {
  const {toImport} = match([film('old', 'A Film'), entry], categories, [
    ...categories,
    film('drafts.new', 'A Film'),
  ])
  assert.equal(byId(toImport).new.title, 'A Film')
  assert.equal(byId(toImport).s.media._ref, 'new')
})

test('uncertain matches are listed until they are decided', () => {
  const run = (decisions) =>
    match(
      [film('old', 'A Film', {year: 1999}), entry],
      categories,
      [...categories, film('new', 'A Film', {year: 2020})],
      decisions,
    )
  assert.equal(run().uncertain[0].candidates[0].why, 'different year')
  assert.deepEqual(run({old: 'separate'}).uncertain, [])
  assert.equal(byId(run({old: 'separate'}).toImport).s.media._ref, 'old')
  assert.equal(byId(run({old: 'new'}).toImport).s.media._ref, 'new')
})

test('a starting category is added only when nothing like it is there', () => {
  const old = [film('old', 'A Film')]
  assert.equal(match(old, categories, []).toImport.length, 2)
  const {toImport} = match(old, categories, [{_id: 'mine', _type: 'category', name: 'film'}])
  assert.equal(byId(toImport).old.category._ref, 'mine')
})

test('only empty fields are filled, and dates are not mixed', () => {
  const fields = {year: 1999, month: 3, day: 4, description: 'Old', credits: [{}]}
  assert.deepEqual(missingFields({description: 'Mine', credits: []}, fields), {
    year: 1999,
    month: 3,
    day: 4,
    credits: [{}],
  })
  assert.deepEqual(missingFields({year: 2000, description: 'Mine', credits: [1]}, fields), {})
})
