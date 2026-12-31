// Keep in step with studio/plugins/lifeLog/mediaTypes.ts (a test compares the two).
export const MEDIA_TYPES = [
  'movie', 'show', 'video', 'videogame', 'boardgame', 'book', 'podcast', 'course', 'concert',
  'play', 'museum', 'event', 'restaurant', 'bar', 'gym', 'store', 'other',
] as const
export type MediaType = (typeof MEDIA_TYPES)[number]

/** Rarely finished in one go, and memos seldom say how long was spent on them. */
export const TAKES_SEVERAL_SITTINGS: readonly string[] = ['show', 'videogame', 'book', 'course']

export const PROGRESS = ['mentioned', 'started', 'ongoing', 'finished'] as const
export type Progress = (typeof PROGRESS)[number]

export interface Extracted {
  title: string
  /** The title as it was transcribed, which may be a mishearing. */
  titleAsHeard: string | null
  /** Null when the entry is an occasion with no film, place or other activity named. */
  type: MediaType | null
  progress: Progress | null
  date: string | null
  dateIsCertain: boolean
  minutes: number | null
  episodes: number | null
  isDateOut: boolean
  people: string[]
  location: string | null
  thoughts: {text: string; quote: boolean}[]
  doubts: string[]
}

export interface Existing {
  media: {_id: string; title?: string; type?: string; runtimeMinutes?: number}[]
  people: {_id: string; name?: string}[]
  locations: {_id: string; place?: string}[]
  sessions: {_id: string; title?: string; date?: string; media?: string}[]
}

export type Doc = {_id: string; _type: string} & Record<string, unknown>
