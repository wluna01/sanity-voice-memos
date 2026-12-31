/** Lowercase with punctuation and extra spacing removed, so only the words themselves are compared. */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’‘]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** True if the phrase appears in the text as whole words. */
export function containsPhrase(text: string, phrase: string): boolean {
  const needle = normalize(phrase)
  return needle.length > 0 && ` ${normalize(text)} `.includes(` ${needle} `)
}

export function sameText(a: string | undefined | null, b: string | undefined | null): boolean {
  return !!a && !!b && normalize(a) === normalize(b)
}
