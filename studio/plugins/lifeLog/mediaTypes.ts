/** What can be logged. The list is fixed in code; finer distinctions are `category` documents. */
export const MEDIA_TYPES = [
  {value: 'movie', title: 'Film'},
  {value: 'show', title: 'TV show'},
  {value: 'video', title: 'Video'},
  {value: 'videogame', title: 'Video game'},
  {value: 'boardgame', title: 'Board game'},
  {value: 'book', title: 'Book'},
  {value: 'podcast', title: 'Podcast'},
  {value: 'course', title: 'Course'},
  {value: 'concert', title: 'Concert'},
  {value: 'play', title: 'Play'},
  {value: 'museum', title: 'Museum'},
  {value: 'event', title: 'Event'},
  {value: 'restaurant', title: 'Restaurant'},
  {value: 'bar', title: 'Bar'},
  {value: 'gym', title: 'Gym'},
  {value: 'store', title: 'Store'},
  {value: 'other', title: 'Other'},
]

/** Rarely finished in one go, so one entry's time says little about the whole. */
export const TAKES_SEVERAL_SITTINGS = ['show', 'videogame', 'book', 'course']

export const mediaTypeTitle = (value: unknown) =>
  MEDIA_TYPES.find((type) => type.value === value)?.title
