import {CheckmarkIcon} from '@sanity/icons/Checkmark'
import {RefreshIcon} from '@sanity/icons/Refresh'
import {SparklesIcon} from '@sanity/icons/Sparkles'
import {useToast} from '@sanity/ui/toast'
import {useState} from 'react'
import {
  type DocumentActionComponent,
  type DocumentActionProps,
  type SanityDocument,
  useClient,
} from 'sanity'
import {useStalled} from './useStalled'

// What the function goes by, so it all has to be saved before it starts.
const basis = ({text, recordedOn, findings}: SanityDocument) =>
  JSON.stringify([text, recordedOn, findings ?? null])

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Asks the process-transcript function to read the memo, or to create the entries. */
function useMarkReady({draft, onComplete}: DocumentActionProps) {
  const client = useClient({apiVersion: '2025-02-19'})
  const toast = useToast()
  const [sending, setSending] = useState(false)

  const send = async (status: 'read' | 'ready') => {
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
      await client.patch(draft._id).set({status}).unset(['error']).commit()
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

const hasFindings = (draft: SanityDocument | null) =>
  Array.isArray(draft?.findings) && draft.findings.length > 0

/** The main button. It first has the memo read, then creates the entries from what you checked. */
export const CreateEntries: DocumentActionComponent = (props) => {
  const {draft} = props
  const {send, sending} = useMarkReady(props)
  const status = draft?.status
  const reading = status === 'read' || status === 'reading'
  const creating = status === 'ready' || status === 'processing'
  const stalled = useStalled(reading || creating, draft?._updatedAt)

  if (status === 'done') {
    return {
      label: 'Entries created',
      icon: CheckmarkIcon,
      disabled: true,
      title: 'They are listed under “Entries from this memo”.',
    }
  }
  const create = creating || status === 'check' || status === 'error'
  if (sending || ((reading || creating) && !stalled)) {
    return {
      label: create ? 'Creating entries…' : 'Reading…',
      icon: SparklesIcon,
      disabled: true,
      title: 'This usually takes under a minute. You can leave this page.',
    }
  }
  const missing = !draft?.text ? 'the transcript' : !draft.recordedOn ? 'the recording date' : null
  const failed = stalled || status === 'error' || status === 'readError'
  return {
    label: failed ? 'Try again' : create ? 'Create entries' : 'Read transcript',
    icon: SparklesIcon,
    tone: 'primary',
    disabled: missing !== null,
    title: missing
      ? `Add ${missing} first.`
      : stalled
        ? 'This is taking too long. Check that the function is deployed.'
        : create
          ? 'Drafts an entry for each thing listed, except what you marked as wrong.'
          : 'Lists what it understood for you to check. Creates nothing yet.',
    onHandle: () => send(create ? 'ready' : 'read'),
  }
}

/** In the menu, for after the transcript has been corrected. Your earlier answers are kept. */
export const ReadAgain: DocumentActionComponent = (props) => {
  const {send, sending} = useMarkReady(props)
  if (props.draft?.status !== 'done' && props.draft?.status !== 'check') return null
  return {
    label: 'Read the transcript again',
    icon: RefreshIcon,
    disabled: sending,
    title: 'For after you changed the text. What you already checked is kept.',
    onHandle: () => send('read'),
  }
}

/** In the menu, for making entries again that you deleted. It uses what you already checked. */
export const CreateAgain: DocumentActionComponent = (props) => {
  const {send, sending} = useMarkReady(props)
  if (props.draft?.status !== 'done') return null
  return {
    label: 'Create entries again',
    icon: RefreshIcon,
    disabled: sending,
    title: 'Entries you already have are left as they are.',
    onHandle: () => send(hasFindings(props.draft) ? 'ready' : 'read'),
  }
}
