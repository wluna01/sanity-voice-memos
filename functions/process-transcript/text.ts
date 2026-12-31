const ORDINALS: Record<string, string> = {
  '1st': 'first', '2nd': 'second', '3rd': 'third', '4th': 'fourth', '5th': 'fifth',
  '6th': 'sixth', '7th': 'seventh', '8th': 'eighth', '9th': 'ninth', '10th': 'tenth',
}

/** Lowercase with punctuation and extra spacing removed, so only the words themselves are compared. */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’‘]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    // Transcripts write “5th” where a title has “Fifth”.
    .replace(/\b(?:[1-9]|10)(?:st|nd|rd|th)\b/g, (word) => ORDINALS[word] ?? word)
}

/** For names, which often lose their accents. */
export const withoutAccents = (text: string) =>
  normalize(text)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')

/** True if the phrase appears in the text as whole words. */
export function containsPhrase(text: string, phrase: string): boolean {
  const needle = normalize(phrase)
  return needle.length > 0 && ` ${normalize(text)} `.includes(` ${needle} `)
}

export function sameText(a: string | undefined | null, b: string | undefined | null): boolean {
  return !!a && !!b && normalize(a) === normalize(b)
}
