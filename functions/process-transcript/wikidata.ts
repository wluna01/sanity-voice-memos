import {isObject, list, type Raw} from './parse'
import {sameText} from './text'

/**
 * A second source for released, credits and runtime. Wikidata is free, needs no key and has no limits on reuse
 * (CC0). It only answers when exactly one work fits, so it never picks between two films with the same title.
 */
const API = 'https://www.wikidata.org/w/api.php'
// Wikimedia asks for a descriptive name. Nothing personal goes in it.
const USER_AGENT = 'voice-memos-to-sanity/1.0 (personal life log, a few requests a day)'
const TIMEOUT = 8000

/** Which property names the maker, by the role set on the category. */
const MAKERS: Record<string, string> = {
  director: 'P57',
  author: 'P50',
  playwright: 'P50',
  developer: 'P178',
  designer: 'P287',
  creator: 'P170',
  host: 'P371',
}
/** Paintings have a creator too. Only something broadcast or in episodes counts as a show. */
const SHOW = ['P449', 'P1113', 'P2437']
const RELEASED = ['P577', 'P580', 'P1191']
const RUNTIME = 'P2047'
const SEASON = 'P4908'
const EDITION_OF = 'P629'
const INSTANCE_OF = 'P31'
const HUMAN = 'Q5'
const MINUTE = 'Q7727'
const GREGORIAN = 'Q1985727'

export interface Work {
  title: string
  role: string
  episodes: boolean
  /** Known already, so it can tell remakes apart. */
  year?: number
}

interface Entity {
  id: string
  labels: Raw
  aliases: Raw
  claims: Raw
}

async function call(params: Record<string, string>, get: typeof fetch): Promise<Raw> {
  const response = await get(`${API}?${new URLSearchParams({...params, format: 'json', formatversion: '2'})}`, {
    headers: {'User-Agent': USER_AGENT},
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (!response.ok) throw new Error(`Wikidata answered ${response.status}.`)
  const body: unknown = await response.json()
  if (!isObject(body) || body.error) throw new Error('Wikidata gave an answer that could not be read.')
  return body
}

async function entities(ids: string[], get: typeof fetch): Promise<Entity[]> {
  if (!ids.length) return []
  const body = await call(
    {action: 'wbgetentities', ids: ids.join('|'), props: 'labels|aliases|claims', languages: 'en|mul'},
    get,
  )
  return Object.values(isObject(body.entities) ? body.entities : {})
    .filter(isObject)
    .map((raw) => ({
      id: String(raw.id),
      labels: isObject(raw.labels) ? raw.labels : {},
      aliases: isObject(raw.aliases) ? raw.aliases : {},
      claims: isObject(raw.claims) ? raw.claims : {},
    }))
}

/** The values of a property, using the ones marked as preferred if there are any. */
function valuesOf({claims}: Entity, property: string): Raw[] {
  const all = list(claims[property]).filter(isObject)
  const preferred = all.filter((claim) => claim.rank === 'preferred')
  return (preferred.length ? preferred : all.filter((claim) => claim.rank !== 'deprecated')).flatMap((claim) => {
    const snak = isObject(claim.mainsnak) ? claim.mainsnak : {}
    const value = isObject(snak.datavalue) ? snak.datavalue.value : undefined
    return isObject(value) ? [value] : []
  })
}

const has = (entity: Entity, property: string) => valuesOf(entity, property).length > 0
const linked = (entity: Entity, property: string) => valuesOf(entity, property).map((value) => String(value.id))

const names = ({labels, aliases}: Entity): string[] =>
  [...Object.values(labels), ...Object.values(aliases).flatMap(list)]
    .filter(isObject)
    .map((label) => String(label.value))
const nameOf = ({labels}: Entity): string | null => {
  const label = [labels.en, labels.mul].find(isObject)
  return label ? String(label.value) : null
}

/** The earliest date, with as much of it as Wikidata is sure of. */
function released(entity: Entity) {
  const property = RELEASED.find((candidate) => has(entity, candidate))
  if (!property) return null
  const dates = valuesOf(entity, property).flatMap((value) => {
    const [, year, month, day] = /^\+(\d+)-(\d\d)-(\d\d)T/.exec(String(value.time)) ?? []
    const precision = Number(value.precision)
    if (!year || precision < 9) return []
    // An old-style calendar date would be some days off.
    const exact = String(value.calendarmodel).endsWith(GREGORIAN)
    return [
      {
        year: Number(year),
        month: exact && precision >= 10 ? Number(month) : null,
        day: exact && precision >= 11 ? Number(day) : null,
      },
    ]
  })
  const first = Math.min(...dates.map((date) => date.year))
  return (
    dates
      .filter((date) => date.year === first)
      // Whole dates before bare years, then the earliest.
      .sort((a, b) => (a.month ?? 13) - (b.month ?? 13) || (a.day ?? 32) - (b.day ?? 32))[0] ?? null
  )
}

function runtime(entity: Entity) {
  const minutes = valuesOf(entity, RUNTIME)
    .filter((value) => String(value.unit).endsWith(`/${MINUTE}`))
    .map((value) => Math.round(Number(value.amount)))
    .filter((value) => value > 0)
  // Several cuts of different lengths can't be told apart.
  return new Set(minutes).size === 1 ? minutes[0] : null
}

/** Facts about a work in the same form as the AI's answer, or null if it can't be pinned down. */
export async function findWork(work: Work, get: typeof fetch = fetch): Promise<Raw | null> {
  const maker = MAKERS[work.role.trim().toLowerCase()]
  if (!maker || (work.role === 'creator' && !work.episodes)) return null
  const search = await call(
    {action: 'wbsearchentities', search: work.title, language: 'en', type: 'item', limit: '10'},
    get,
  )
  const ids = list(search.search)
    .filter(isObject)
    .map((hit) => String(hit.id))
  const fits = (await entities(ids, get)).filter(
    (entity) =>
      names(entity).some((name) => sameText(name, work.title)) &&
      has(entity, maker) &&
      !has(entity, SEASON) &&
      !has(entity, EDITION_OF) &&
      (work.role !== 'creator' || SHOW.some((property) => has(entity, property))) &&
      (!work.year || released(entity)?.year === work.year),
  )
  if (fits.length !== 1) return null
  const [found] = fits
  const makers = await entities(linked(found, maker).slice(0, 4), get)
  return {
    released: released(found),
    credits: makers.flatMap((entity): Raw[] => {
      const name = nameOf(entity)
      if (!name) return []
      if (!linked(entity, INSTANCE_OF).includes(HUMAN)) return [{kind: 'group', name}]
      const words = name.split(/\s+/)
      const lastName = words.length > 1 ? words.pop() : null
      return [{kind: 'person', firstName: words.join(' '), lastName}]
    }),
    runtimeMinutes: runtime(found),
  }
}
