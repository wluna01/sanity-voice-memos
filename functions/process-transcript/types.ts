export const PROGRESS = ['mentioned', 'started', 'ongoing', 'finished'] as const
export type Progress = (typeof PROGRESS)[number]

export interface Extracted {
  title: string
  /** The title as it was transcribed, which may be a mishearing. */
  titleAsHeard: string | null
  /** The set, such as a trilogy, that was split into separate works. */
  partOf: string | null
  /** The AI's label for a known category. With no category at all, the entry is an occasion with no activity. */
  category: string | null
  /** A name, for when no known category fits. */
  newCategory: string | null
  progress: Progress | null
  date: string | null
  dateIsCertain: boolean
  minutes: number | null
  episodes: number | null
  isDateOut: boolean
  /** Keys of people in the answer's own list. */
  people: string[]
  location: string | null
  thoughts: {text: string; quote: boolean}[]
  doubts: string[]
}

export interface KnownCategory {
  _id: string
  name?: string
  sittings?: 'one' | 'several' | 'episodes'
}

export interface KnownPerson {
  _id: string
  firstName?: string
  lastName?: string
  context?: string
  otherSpellings?: string[]
}

export interface MentionedPerson {
  key: string
  heardAs: string
  firstName: string
  lastName: string | null
  context: string | null
  match: string | null
  couldBe: string[]
}

export interface Existing {
  media: {_id: string; title?: string; category?: string; runtimeMinutes?: number}[]
  categories: KnownCategory[]
  people: KnownPerson[]
  locations: {_id: string; place?: string}[]
  sessions: {_id: string; title?: string; date?: string; media?: string}[]
}

export type Doc = {_id: string; _type: string} & Record<string, unknown>
