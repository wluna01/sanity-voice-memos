import {isObject, list, text, type Raw} from './parse'
import {sameText, withoutAccents} from './text'

/**
 * Free catalogs that need no key. Each answers only when exactly one work fits the title, in the same form as
 * the AI's answer.
 */
const TIMEOUT = 8000

export async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: {'User-Agent': 'voice-memos-to-sanity/1.0 (personal life log, a few requests a day)'},
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}.`)
  return response.json()
}

const PARTICLES = /^(da|de|del|della|den|der|di|du|la|le|van|von)$/i

/** Splits a full name, taking the last word as the last name, along with a "de" or "Le" before it. */
export function personCredit(name: string): Raw {
  const words = name.trim().split(/\s+/)
  let split = words.length - 1
  while (split > 1 && PARTICLES.test(words[split - 1])) split--
  if (split < 1) return {kind: 'person', firstName: name.trim(), lastName: null}
  return {kind: 'person', firstName: words.slice(0, split).join(' '), lastName: words.slice(split).join(' ')}
}

/** https://openlibrary.org/dev/docs/api/search. It knows the year of a book, not the day. */
export async function findBook(title: string): Promise<Raw | null> {
  const params = new URLSearchParams({title, fields: 'title,author_name,first_publish_year', limit: '20'})
  const body = await getJson(`https://openlibrary.org/search.json?${params}`)
  const books = (isObject(body) ? list(body.docs) : [])
    .filter(isObject)
    .filter((book) => sameText(text(book.title), title) && text(list(book.author_name)[0]))
  // Several records of one book by the same author are fine. Two authors mean two books.
  const authors = new Map(
    books.map((book) => text(list(book.author_name)[0])!).map((name) => [withoutAccents(name), name]),
  )
  if (authors.size !== 1) return null
  const years = books.map((each) => each.first_publish_year).filter((year) => typeof year === 'number')
  return {
    released: years.length ? {year: Math.min(...years)} : null,
    // Later names are often translators and illustrators.
    credits: [personCredit([...authors.values()][0])],
  }
}

/** https://www.tvmaze.com/api */
export async function findShow(title: string, year?: number): Promise<Raw | null> {
  const body = await getJson(`https://api.tvmaze.com/search/shows?${new URLSearchParams({q: title})}`)
  const shows = list(body)
    .filter(isObject)
    .map((hit) => hit.show)
    .filter(isObject)
    .filter((show) => sameText(text(show.name), title))
    .filter((show) => !year || text(show.premiered)?.startsWith(`${year}-`))
  if (shows.length !== 1) return null
  const [first, month, day] = (text(shows[0].premiered) ?? '').split('-').map(Number)
  return {
    released: first ? {year: first, month, day} : null,
    runtimeMinutes: shows[0].averageRuntime ?? shows[0].runtime,
  }
}
