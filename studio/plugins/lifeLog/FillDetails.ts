import {SparklesIcon} from '@sanity/icons/Sparkles'
import {useToast} from '@sanity/ui/toast'
import {useState} from 'react'
import {type DocumentActionComponent, type SanityDocument, useClient} from 'sanity'
import {useStalled} from './useStalled'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// What the function goes by, so these have to be saved before it starts.
const identity = (doc: SanityDocument) =>
  JSON.stringify([doc.title, doc.place, (doc.category as {_ref?: string} | undefined)?._ref])

/** Asks the function to fill in the empty details of an activity or place. */
export const FillDetails: DocumentActionComponent = ({id, draft, published, type, onComplete}) => {
  const client = useClient({apiVersion: '2025-02-19'})
  const toast = useToast()
  const [sending, setSending] = useState(false)
  const doc = draft ?? published
  const running = doc?.lookup === 'wanted' || doc?.lookup === 'running'
  const stalled = useStalled(running, doc?._updatedAt)
  const ready = type === 'location' ? !!doc?.place : !!doc?.title && !!doc.category

  const send = async () => {
    if (!doc) return
    setSending(true)
    const draftId = `drafts.${id}`
    try {
      if (draft) {
        for (let tries = 0; ; tries++) {
          const saved = await client.fetch<SanityDocument | null>(
            '*[_id == $draftId][0]',
            {draftId},
            {perspective: 'raw'},
          )
          if (saved && identity(saved) === identity(draft)) break
          if (tries === 10)
            throw new Error('Your latest changes are still saving. Try again shortly.')
          await wait(500)
        }
      }
      // Something published is filled in where it is, so that it doesn't need publishing again.
      await client
        .patch(draft ? draftId : id)
        .set({lookup: 'wanted'})
        .unset(['lookupNote'])
        .commit()
    } catch (error) {
      toast.push({
        status: 'error',
        title: 'Not started',
        description: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setSending(false)
      onComplete()
    }
  }

  const busy = sending || (running && !stalled)
  return {
    label: busy
      ? 'Filling in details…'
      : doc?.lookup === 'error'
        ? 'Fill in details (try again)'
        : 'Fill in details',
    icon: SparklesIcon,
    disabled: busy || !ready,
    title: ready
      ? 'Looks for whatever is still empty. What you wrote stays as it is.'
      : type === 'location'
        ? 'Add the name of the place first.'
        : 'Add a title and a category first.',
    onHandle: send,
  }
}
