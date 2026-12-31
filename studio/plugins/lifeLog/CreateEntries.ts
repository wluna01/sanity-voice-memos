import {CheckmarkIcon} from '@sanity/icons/Checkmark'
import {RefreshIcon} from '@sanity/icons/Refresh'
import {SparklesIcon} from '@sanity/icons/Sparkles'
import type {DocumentActionComponent, SanityDocument} from 'sanity'
import {useMarkReady} from './useMarkReady'
import {useStalled} from './useStalled'

const hasFindings = (draft: SanityDocument | null) =>
  Array.isArray(draft?.findings) && draft.findings.length > 0

/** The main button. It first has the memo read, then creates the entries from what you checked. */
export const CreateEntries: DocumentActionComponent = (props) => {
  const {draft} = props
  const {send, sending} = useMarkReady(props.draft, props.onComplete)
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
          ? 'Drafts an entry for each thing listed, except what you marked with an X.'
          : 'Lists what it understood for you to check. Creates nothing yet.',
    onHandle: () => send(create ? 'ready' : 'read'),
  }
}

/** In the menu, for after the transcript has been corrected. Your earlier answers are kept. */
export const ReadAgain: DocumentActionComponent = (props) => {
  const {send, sending} = useMarkReady(props.draft, props.onComplete)
  if (props.draft?.status !== 'done' && props.draft?.status !== 'check') return null
  return {
    label: 'Read the transcript again',
    icon: RefreshIcon,
    disabled: sending,
    title: 'For after you changed the text. What you already marked is kept.',
    onHandle: () => send('read'),
  }
}

/** In the menu, for making entries again that you deleted. It uses what you already checked. */
export const CreateAgain: DocumentActionComponent = (props) => {
  const {send, sending} = useMarkReady(props.draft, props.onComplete)
  if (props.draft?.status !== 'done') return null
  return {
    label: 'Create entries again',
    icon: RefreshIcon,
    disabled: sending,
    title: 'Entries you already have are left as they are.',
    onHandle: () => send(hasFindings(props.draft) ? 'ready' : 'read'),
  }
}
