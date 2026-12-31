import {LockIcon} from '@sanity/icons/Lock'
import type {DocumentActionComponent} from 'sanity'

// Discarding goes back to the published version, which a transcript never has.
const HIDDEN = ['publish', 'schedule', 'duplicate', 'discardChanges']

/** The studio makes the first action the main button, so without this one it would be Delete. */
const KeptAsDraft: DocumentActionComponent = () => ({
  label: 'Kept as a draft',
  icon: LockIcon,
  disabled: true,
  title: 'Transcripts are never published. Changes save as you type.',
})

/**
 * Drafts can't be read without signing in, even on a public dataset. Transcripts rely on that, so
 * every way to publish one is removed.
 */
export const transcriptActions = (actions: DocumentActionComponent[]) => [
  KeptAsDraft,
  ...actions.filter(({action}) => !action || !HIDDEN.includes(action)),
]
