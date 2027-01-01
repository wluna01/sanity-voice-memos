import type {SanityClient} from '@sanity/client'
import {getJson} from './http'
import {isObject, list, text} from './parse'
import {containsPhrase, sameText, withoutAccents} from './text'
import type {Doc} from './types'

/** Covers are stored in Sanity, so each one has to be small. */
export const MOST_BYTES = 500_000

export interface CoverSource {
  /** Tried in order until one is small enough. */
  urls: string[]
  name: 'Open Library' | 'TVmaze'
  page: string
}

const SEVERAL_BOOKS = /\b(box(ed)? set|omnibus|\d+ books|books \d)/i

/**
 * The cover of an English edition of this very book. The cover Open Library shows for a book as a whole can be
 * of any translation, or of a volume with several books in it. The author must be known, because many books
 * share a title.
 */
export async function bookCover(title: string, authors: string[]): Promise<CoverSource | null> {
  if (!authors.length) return null
  const wanted = authors.map(withoutAccents)
  const quoted = (words: string) => `"${words.replaceAll('"', ' ')}"`
  const params = new URLSearchParams({
    // For each book, "editions" then holds the edition that fits these words best.
    q: `title:${quoted(title)} author:${quoted(authors[0])} language:eng`,
    lang: 'en',
    // Without the book's own key, no editions come back.
    fields: 'key,title,author_name,editions,editions.key,editions.title,editions.subtitle,editions.language,editions.cover_i',
    limit: '10',
  })
  const body = await getJson(`https://openlibrary.org/search.json?${params}`)
  const book = (isObject(body) ? list(body.docs) : [])
    .filter(isObject)
    .filter((work) => list(work.author_name).some((name) => wanted.includes(withoutAccents(String(name)))))
    // "Dune Messiah & Children of Dune" is another book. "Cien años de soledad" may be this one.
    .filter((work) => {
      const name = text(work.title) ?? ''
      return sameText(name, title) || !containsPhrase(name, title)
    })
    .flatMap((work) => (isObject(work.editions) ? list(work.editions.docs) : []))
    .filter(isObject)
    .find(
      (edition) =>
        edition.cover_i &&
        list(edition.language).includes('eng') &&
        sameText(text(edition.title), title) &&
        !SEVERAL_BOOKS.test(text(edition.subtitle) ?? ''),
    )
  if (!book) return null
  const image = `https://covers.openlibrary.org/b/id/${Number(book.cover_i)}`
  return {
    urls: [`${image}-L.jpg?default=false`, `${image}-M.jpg?default=false`],
    name: 'Open Library',
    page: `https://openlibrary.org${text(book.key) ?? ''}`,
  }
}

/** A show needs a known year, because remakes share a title. */
export async function showCover(title: string, year: number | undefined): Promise<CoverSource | null> {
  if (!year) return null
  const body = await getJson(`https://api.tvmaze.com/search/shows?${new URLSearchParams({q: title})}`)
  const shows = list(body)
    .filter(isObject)
    .map((hit) => hit.show)
    .filter(isObject)
    .filter((show) => sameText(text(show.name), title) && text(show.premiered)?.startsWith(`${year}-`))
  const image = shows.length === 1 ? shows[0].image : null
  if (!isObject(image)) return null
  const urls = [text(image.original), text(image.medium)].filter((url) => url !== null)
  return {urls, name: 'TVmaze', page: text(shows[0].url) ?? 'https://www.tvmaze.com'}
}

async function download(url: string): Promise<Buffer | null> {
  const response = await fetch(url, {signal: AbortSignal.timeout(15_000)})
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return null
  if (Number(response.headers.get('content-length')) > MOST_BYTES) {
    await response.body?.cancel()
    return null
  }
  const image = Buffer.from(await response.arrayBuffer())
  return image.length && image.length <= MOST_BYTES ? image : null
}

/** Stores the cover in Sanity with a note of where it came from. */
export async function storeCover(client: SanityClient, source: CoverSource, title: string) {
  for (const url of source.urls) {
    const image = await download(url)
    if (!image) continue
    const asset = await client.assets.upload('image', image, {
      filename: 'cover.jpg',
      title,
      creditLine: source.name,
      source: {id: url, name: source.name, url: source.page},
    })
    return {_type: 'image', asset: {_type: 'reference', _ref: asset._id}}
  }
  return null
}

/** The cover for one activity, or null if there is none to be had. */
export async function findCover(
  client: SanityClient,
  doc: Doc,
  work: {role?: string; episodes: boolean; makers: string[]},
): Promise<{cover: object; from: string} | null> {
  const title = String(doc.title)
  const source =
    work.role === 'author'
      ? await bookCover(title, work.makers)
      : work.episodes && work.role === 'creator'
        ? await showCover(title, typeof doc.year === 'number' ? doc.year : undefined)
        : null
  const cover = source && (await storeCover(client, source, title))
  return cover ? {cover, from: source.name} : null
}
