import {DRAFT, collapse, link, makeId} from './documents'
import {text, type Raw} from './parse'
import {normalize, sameText, withoutAccents} from './text'
import {PLACE_KINDS, type Doc, type KnownLocation} from './types'

/** What a place can be in. A neighborhood is only ever in a city, so links can't go round in circles. */
const AREAS = ['city', 'neighborhood']

type Place = KnownLocation & {published: boolean}

const sameName = (a: string | undefined, b: string | undefined) =>
  !!a && !!b && withoutAccents(a) === withoutAccents(b)

/** The neighborhood and city that a place is in, nearest first. */
export function areasOf(location: KnownLocation, locations: KnownLocation[]): KnownLocation[] {
  const area = locations.find(({_id}) => _id === location.within)
  const around = area && locations.find(({_id}) => _id === area.within)
  return [area, around].filter((each) => each !== undefined)
}

/** The name of the city a place is in, if it is known. */
export const cityOf = (location: KnownLocation, locations: KnownLocation[]) =>
  areasOf(location, locations).find(({kind}) => kind === 'city')?.place ?? location.city

/** A place as you would write it: its name, neighborhood and city. */
export const describePlace = (location: KnownLocation, locations: KnownLocation[]) => {
  const areas = areasOf(location, locations).map(({place}) => place)
  return [location.place, ...(areas.length ? areas : [location.city])].filter(Boolean).join(', ')
}

/** The cities and neighborhoods there are, so that the AI calls them by the same names. */
export function describeAreas(locations: KnownLocation[]): string {
  const all = collapse(locations)
  return (
    all
      .filter(({kind, place}) => place && AREAS.includes(kind ?? ''))
      .map((area) => `${area.kind}: ${[describePlace(area, all), area.country].filter(Boolean).join(', ')}`)
      .sort()
      .join('\n') || '(none yet)'
  )
}

/** Finds the cities and neighborhoods that places are in, and drafts the ones that are missing. */
export function areaLinker(locations: Place[], add: (doc: Doc) => void, source: string) {
  const all = [...locations]
  const linkTo = (area: Place) => link('location', area._id, area.published)

  const create = (id: string, fields: {place: string; kind: string; country?: string}, city?: Place) => {
    const area = {_id: id, ...fields, within: city?._id, published: false}
    add({
      _id: DRAFT + id,
      _type: 'location',
      ...fields,
      ...(city && {within: linkTo(city)}),
      filledIn: [
        `kind of place (${source})`,
        ...(city ? [`located in (${source})`] : []),
        ...(fields.country ? [`country (${source})`] : []),
      ],
    })
    all.push(area)
    return area
  }

  /** The link for "Located in", or nothing if the city isn't known. */
  return (raw: Raw, place: {name: string; kind?: string}) => {
    const cityName = text(raw.city)
    if (!cityName || place.kind === 'city' || sameName(cityName, place.name)) return undefined
    const country = text(raw.country) ?? undefined
    const city =
      all.find(
        (each) =>
          each.kind === 'city' &&
          sameName(each.place, cityName) &&
          // There is a Paris in Texas too.
          (!each.country || !country || sameText(each.country, country)),
      ) ??
      create(makeId('location', 'city', normalize(cityName), normalize(country ?? '')), {
        place: cityName,
        kind: 'city',
        ...(country && {country}),
      })

    const name = text(raw.neighborhood)
    if (!name || place.kind === 'neighborhood' || sameName(name, cityName) || sameName(name, place.name)) {
      return linkTo(city)
    }
    const known = all.filter((each) => each.kind === 'neighborhood' && sameName(each.place, name))
    const neighborhood = known.find((each) => each.within === city._id)
    if (neighborhood) return linkTo(neighborhood)
    // Every big city has a Chinatown. One that isn't linked yet could be in either city, so only the city is sure.
    if (known.some((each) => !each.within)) return linkTo(city)
    return linkTo(
      create(makeId('location', 'neighborhood', normalize(name), city._id), {place: name, kind: 'neighborhood'}, city),
    )
  }
}

export const placeKind = (value: unknown) => PLACE_KINDS.find((known) => known === value)
