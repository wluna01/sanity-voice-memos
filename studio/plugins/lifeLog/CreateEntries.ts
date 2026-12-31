import {CheckmarkIcon} from '@sanity/icons/Checkmark'
import {RefreshIcon} from '@sanity/icons/Refresh'
import {SparklesIcon} from '@sanity/icons/Sparkles'
import {useToast} from '@sanity/ui/toast'
import {useEffect, useState} from 'react'
import {
  type DocumentActionComponent,
  type DocumentActionProps,
  type SanityDocument,
  useClient,
} from 'sanity'

/** Longer than the function may run (5 minutes), so a run that died can be started again. */
const STALLED_AFTER = 6 * 60 * 1000

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Marks the transcript as ready, which is what the process-transcript function listens for. */
function useMarkReady({draft, onComplete}: DocumentActionProps) {
  const client = useClient({apiVersion: '2025-02-19'})
  const toast = useToast()
  const [sending, setSending] = useState(false)

  const send = async () => {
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
        if (saved && saved.text === draft.text && saved.recordedOn === draft.recordedOn) break
        if (tries === 10)
          throw new Error('Your latest changes are still saving. Try again shortly.')
        await wait(500)
      }
      await client.patch(draft._id).set({status: 'ready'}).unset(['error']).commit()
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
  return {send, sending}
}

function useStalled(running: boolean, updatedAt: string | undefined) {
  const [stalledAt, setStalledAt] = useState<string>()
  useEffect(() => {
    if (!running || !updatedAt) return undefined
    const left = Date.parse(updatedAt) + STALLED_AFTER - Date.now()
    const timer = setTimeout(() => setStalledAt(updatedAt), Math.max(0, left))
    return () => clearTimeout(timer)
  }, [running, updatedAt])
  return running && stalledAt === updatedAt
}

export const CreateEntries: DocumentActionComponent = (props) => {
  const {draft} = props
  const {send, sending} = useMarkReady(props)
  const status = draft?.status
  const running = status === 'ready' || status === 'processing'
  const stalled = useStalled(running, draft?._updatedAt)

  if (status === 'done') {
    return {
      label: 'Entries created',
      icon: CheckmarkIcon,
      disabled: true,
      title: 'They are listed under “Entries from this memo”.',
    }
  }
  if (sending || (running && !stalled)) {
    return {
      label: 'Creating entries…',
      icon: SparklesIcon,
      disabled: true,
      title: 'This usually takes under a minute. You can leave this page.',
    }
  }
  const missing = !draft?.text ? 'the transcript' : !draft.recordedOn ? 'the recording date' : null
  return {
    label: status === 'error' || stalled ? 'Try again' : 'Create entries',
    icon: SparklesIcon,
    tone: 'primary',
    disabled: missing !== null,
    title: missing
      ? `Add ${missing} first.`
      : stalled
        ? 'This is taking too long. Check that the function is deployed.'
        : 'Drafts an entry for each thing you did, for you to review.',
    onHandle: send,
  }
}

/** In the menu, for after the transcript has been corrected. */
export const ReadAgain: DocumentActionComponent = (props) => {
  const {send, sending} = useMarkReady(props)
  if (props.draft?.status !== 'done') return null
  return {
    label: 'Create entries again',
    icon: RefreshIcon,
    disabled: sending,
    title: 'Entries you already have are left as they are.',
    onHandle: send,
  }
}
