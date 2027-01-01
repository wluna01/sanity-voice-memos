const TIMEOUT = 8000

/** How long one run may spend waiting for a busy catalog. The function itself has five minutes. */
const PATIENCE = 100_000
let patience = PATIENCE
export const resetPatience = () => {
  patience = PATIENCE
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Waits if there is time left for it, and says whether it did. */
export async function pause(ms: number): Promise<boolean> {
  if (ms > patience) return false
  patience -= ms
  await wait(ms)
  return true
}

/** The answer of a free catalog. A busy one says how long to wait, so this waits and asks again. */
export async function getJson(url: string): Promise<unknown> {
  for (let tries = 1; ; tries++) {
    let response: Response
    try {
      response = await fetch(url, {
        // Catalogs ask for a descriptive name. Nothing personal goes in it.
        headers: {'User-Agent': 'voice-memos-to-sanity/1.0 (personal life log, a few requests a day)'},
        signal: AbortSignal.timeout(TIMEOUT),
      })
    } catch (error) {
      // A dropped connection often works the second time.
      if (tries > 1) throw error
      await wait(500)
      continue
    }
    if (response.ok) return response.json()
    const seconds = Number(response.headers.get('retry-after'))
    const again = tries < 4 && response.status === 429 && seconds > 0 && (await pause((seconds + 1) * 1000))
    if (!again) throw new Error(`${new URL(url).host} answered ${response.status}.`)
  }
}
