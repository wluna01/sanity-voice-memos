import {MEDIA_TYPES, PROGRESS, type Extracted, type MediaType, type MentionedPerson} from './types'

type Raw = Record<string, unknown>

const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const texts = (value: unknown) =>
  list(value)
    .map(text)
    .filter((item) => item !== null)
const positive = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : null

function items(response: unknown, key: string): Raw[] {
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

/** The AI's JSON is not guaranteed to follow the prompt, so every value is checked here. */
export function parseEntries(response: unknown): Extracted[] {
  return items(response, 'entries').map((raw, index) => {
    const title = text(raw.title)
    if (!title) throw new Error(`The AI returned entry ${index + 1} without a title.`)
    const doubts = texts(raw.doubts)
    let type: MediaType | null = null
    if (raw.type !== null && raw.type !== undefined) {
      type = MEDIA_TYPES.find((known) => known === raw.type) ?? 'other'
      if (type !== raw.type) doubts.push(`The AI used an unknown type, "${String(raw.type)}".`)
    }
    return {
      title,
      titleAsHeard: text(raw.titleAsHeard),
      type,
      progress: PROGRESS.find((known) => known === raw.progress) ?? null,
      date: text(raw.date),
      dateIsCertain: raw.dateIsCertain === true,
      minutes: positive(raw.minutes),
      episodes: positive(raw.episodes),
      isDateOut: raw.isDateOut === true,
      people: texts(raw.people),
      location: text(raw.location),
      thoughts: list(raw.thoughts)
        .filter(isObject)
        .map((piece) => ({text: text(piece.text) ?? '', quote: piece.quote === true}))
        .filter((piece) => piece.text),
      doubts,
    }
  })
}
