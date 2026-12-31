import {useToast} from '@sanity/ui/toast'
import {useEffect, useRef, useState} from 'react'
import {type SanityDocument, useClient} from 'sanity'

// The server returns the same fields in another order than the form has them.
const sorted = (_: string, value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value

// What the function goes by, so it all has to be saved before it starts.
const basis = ({text, recordedOn, findings}: SanityDocument) =>
  JSON.stringify([text, recordedOn, findings ?? null], sorted)

const SAVE_LIMIT = 30_000

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Asks the process-transcript function to read the memo, or to create the entries. */
export function useMarkReady(draft: SanityDocument | null, onComplete?: () => void) {
  const client = useClient({apiVersion: '2025-02-19'})
  const toast = useToast()
  const [busy, setBusy] = useState<'saving' | 'starting' | null>(null)
  // Changes made while waiting count too.
  const latest = useRef(draft)
  useEffect(() => {
    latest.current = draft
  }, [draft])

  const send = async (status: 'read' | 'ready', values: {recordedOn?: string} = {}) => {
    if (!draft) return
    setBusy('saving')
    try {
      // The form can be a moment ahead of the server. Wait, so the function doesn't read an old version.
      const started = Date.now()
      for (;;) {
        const saved = await client.fetch<SanityDocument | null>(
          '*[_id == $id][0]',
          {id: draft._id},
          {perspective: 'raw'},
        )
        if (saved && basis(saved) === basis(latest.current ?? draft)) break
        if (Date.now() - started > SAVE_LIMIT) {
          throw new Error('Your changes are not being saved. Check your connection.')
        }
        await wait(500)
      }
      setBusy('starting')
      await client
        .patch(draft._id)
        .set({...values, status})
        .unset(['error'])
        .commit()
    } catch (error) {
      toast.push({
        status: 'error',
        title: 'Not started',
        description: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setBusy(null)
      onComplete?.()
    }
  }
  return {send, busy}
}
