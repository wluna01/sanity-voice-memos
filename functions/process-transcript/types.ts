/** The kinds a location can have in the studio. */
export const PLACE_KINDS = [
  'city',
  'neighborhood',
  'theater',
  'venue',
  'museum',
  'restaurant',
  'bar',
  'shop',
  'park',
  'home',
  'other',
] as const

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
  /** Keys of people in the answer's own list. */
  people: string[]
  location: string | null
  /** What the memo says that helps to identify the work or place. Used for the look-up, never saved. */
  clues: string | null
  thoughts: {text: string; quote: boolean}[]
  doubts: string[]
}

export interface KnownCategory {
  _id: string
  name?: string
  sittings?: 'one' | 'several' | 'episodes'
  /** The role of whoever makes it, such as director. Empty for places and the like. */
  madeBy?: string
}

export interface KnownPerson {
  _id: string
  firstName?: string
  lastName?: string
  context?: string
  otherSpellings?: string[]
}

export interface KnownCreator {
  _id: string
  kind?: 'person' | 'group'
  firstName?: string
  lastName?: string
  name?: string
}

export interface KnownLocation {
  _id: string
  place?: string
  kind?: string
  country?: string
  /** ID of the city or neighborhood it is in. */
  within?: string
  /** Typed by hand before places linked to their city. */
  city?: string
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
  locations: KnownLocation[]
  creators: KnownCreator[]
  sessions: {_id: string; title?: string; date?: string; media?: string}[]
}

export type Doc = {_id: string; _type: string} & Record<string, unknown>
