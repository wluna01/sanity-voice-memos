import {useToast} from '@sanity/ui/toast'
import {useState} from 'react'
import {type SanityDocument, useClient} from 'sanity'

// What the function goes by, so it all has to be saved before it starts.
const basis = ({text, recordedOn, findings}: SanityDocument) =>
  JSON.stringify([text, recordedOn, findings ?? null])

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Asks the process-transcript function to read the memo, or to create the entries. */
export function useMarkReady(draft: SanityDocument | null, onComplete?: () => void) {
  const client = useClient({apiVersion: '2025-02-19'})
  const toast = useToast()
  const [sending, setSending] = useState(false)

  const send = async (status: 'read' | 'ready', values: {recordedOn?: string} = {}) => {
    if (!draft) return
    setSending(true)
    try {
      // The form can be a moment ahead of the server. Wait, so the function doesn't read an old version.
      for (let tries = 0; ; tries++) {
        const saved = await client.fetch<SanityDocument | null>(
          '*[_id == $id][0]',
          {id: draft._id},
          {perspective: 'raw'},
        )
        if (saved && basis(saved) === basis(draft)) break
        if (tries === 10)
          throw new Error('Your latest changes are still saving. Try again shortly.')
        await wait(500)
      }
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
      setSending(false)
      onComplete?.()
    }
  }
  return {send, sending}
}
