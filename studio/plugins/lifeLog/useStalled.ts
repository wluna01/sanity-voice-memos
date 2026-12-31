import {useEffect, useState} from 'react'

/** Longer than the function may run (5 minutes), so a run that died can be started again. */
const STALLED_AFTER = 6 * 60 * 1000

export function useStalled(running: boolean, updatedAt: string | undefined) {
  const [stalledAt, setStalledAt] = useState<string>()
  useEffect(() => {
    if (!running || !updatedAt) return undefined
    const left = Date.parse(updatedAt) + STALLED_AFTER - Date.now()
    const timer = setTimeout(() => setStalledAt(updatedAt), Math.max(0, left))
    return () => clearTimeout(timer)
  }, [running, updatedAt])
  return running && stalledAt === updatedAt
}
