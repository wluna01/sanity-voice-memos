import {containsPhrase, normalize, sameText} from './text'
import type {KnownPerson, MentionedPerson} from './types'

export const fullName = (person: {firstName?: string | null; lastName?: string | null}) =>
  [person.firstName, person.lastName].filter(Boolean).join(' ')

const described = (person: KnownPerson | MentionedPerson) =>
  person.context ? `${fullName(person)} (${person.context})` : fullName(person)

/** How the AI refers to people already in the studio. Shorter and safer than document IDs. */
export const refFor = (index: number) => `p${index + 1}`

/** The list of known people given to the AI. */
export function describePeople(people: KnownPerson[]): string {
  return people
    .map((person, index) =>
      [
        `${refFor(index)}: ${fullName(person)}`,
        person.context && `known from: ${person.context}`,
        person.otherSpellings?.length && `also written: ${person.otherSpellings.join(', ')}`,
      ]
        .filter(Boolean)
        .join('; '),
    )
    .join('\n')
}

export type Resolution =
  | {kind: 'known'; person: KnownPerson; reason: string | null}
  | {kind: 'new'; reason: string}
  | {kind: 'unclear'; reason: string}

/**
 * Decides who a mentioned person is. The AI proposes, using the context, and this checks the proposal
 * against the names. When two people could fit nobody is linked, and people are never merged.
 */
export function resolvePerson(mentioned: MentionedPerson, people: KnownPerson[]): Resolution {
  const byRef = (ref: string) => people.find((_, index) => refFor(index) === ref)
  const names = (person: KnownPerson) => [
    person.firstName,
    fullName(person),
    ...(person.otherSpellings ?? []),
  ]
  const heard = [mentioned.heardAs, fullName(mentioned)]
  const sameName = people.filter(
    (person) =>
      names(person).some((name) => heard.some((other) => sameText(name, other))) &&
      // A different surname means someone else.
      !(person.lastName && mentioned.lastName && !sameText(person.lastName, mentioned.lastName)),
  )
  const match = mentioned.match ? byRef(mentioned.match) : undefined
  const couldBe = mentioned.couldBe.map(byRef).filter((person) => person !== undefined)

  if (match && !couldBe.some((person) => person !== match)) {
    let reason: string | null = null
    // "My girlfriend" needs no check when that is how the known person is described.
    const [, relationship] = /^(?:my|our)\s+(.+)/i.exec(mentioned.heardAs) ?? []
    const byRelationship = !!relationship && containsPhrase(match.context ?? '', relationship)
    if (!sameName.includes(match) && !byRelationship) reason = `Took "${mentioned.heardAs}" to be ${described(match)}.`
    else if (sameName.includes(match) && sameName.length > 1) {
      const others = sameName.filter((person) => person !== match).map(described)
      reason = `Took "${mentioned.heardAs}" to be ${described(match)}, not ${others.join(' or ')}.`
    }
    return {kind: 'known', person: match, reason}
  }

  const options = [...new Set([...(match ? [match] : []), ...couldBe, ...sameName])]
  // The AI says this is someone new. With the same name as someone known, that needs a context to back it up.
  if (!match && !couldBe.length && (!sameName.length || mentioned.context)) {
    const known = sameName.length ? ` You already have ${sameName.map(described).join(' and ')}.` : ''
    return {kind: 'new', reason: `${described(mentioned)} is a new person.${known}`}
  }
  return {
    kind: 'unclear',
    reason: `"${mentioned.heardAs}" could be ${options.map(described).join(' or ')}, or someone new. Add them under People.`,
  }
}

/** Two mentions are the same new person only if the name and the context both agree. */
export const personKey = (person: MentionedPerson) => [fullName(person), person.context ?? ''].map(normalize)
