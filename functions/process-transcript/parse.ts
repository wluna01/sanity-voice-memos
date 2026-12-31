import {PROGRESS, type Extracted, type MentionedPerson} from './types'

export type Raw = Record<string, unknown>

export const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
export const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)
export const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
export const texts = (value: unknown) =>
  list(value)
    .map(text)
    .filter((item) => item !== null)
export const positive = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : null

export function items(response: unknown, key: string): Raw[] {
  if (!isObject(response) || !Array.isArray(response[key])) {
    throw new Error(`The AI's answer was not in the expected form (no "${key}" list).`)
  }
  return response[key].filter(isObject)
}

export function parsePeople(response: unknown): MentionedPerson[] {
  return items(response, 'people').flatMap((raw) => {
    const key = text(raw.key)
    const firstName = text(raw.firstName)
    if (!key || !firstName) return []
    return [
      {
        key,
        firstName,
        lastName: text(raw.lastName),
        heardAs: text(raw.heardAs) ?? firstName,
        context: text(raw.context),
        match: text(raw.match),
        couldBe: texts(raw.couldBe),
      },
    ]
  })
}

export function isRealDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const parsed = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date)
}

/** The day the speaker says it is, if they say so. */
export function parseStatedDate(response: unknown): string | null {
  const date = isObject(response) ? text(response.statedDate) : null
  return date && isRealDate(date) ? date : null
}

/** The AI's JSON is not guaranteed to follow the prompt, so every value is checked here. */
export function parseEntries(response: unknown): Extracted[] {
  return items(response, 'entries').map((raw, index) => {
    const title = text(raw.title)
    if (!title) throw new Error(`The AI returned entry ${index + 1} without a title.`)
    return {
      title,
      titleAsHeard: text(raw.titleAsHeard),
      partOf: text(raw.partOf),
      category: text(raw.category),
      newCategory: text(raw.newCategory),
      progress: PROGRESS.find((known) => known === raw.progress) ?? null,
      date: text(raw.date),
      dateIsCertain: raw.dateIsCertain === true,
      minutes: positive(raw.minutes),
      episodes: positive(raw.episodes),
      people: texts(raw.people),
      location: text(raw.location),
      clues: text(raw.clues),
      thoughts: list(raw.thoughts)
        .filter(isObject)
        .map((piece) => ({text: text(piece.text) ?? '', quote: piece.quote === true}))
        .filter((piece) => piece.text),
      doubts: texts(raw.doubts),
    }
  })
}
