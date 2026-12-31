import type {DocumentActionComponent} from 'sanity'
import {CreateAgain, CreateEntries, ReadAgain} from './CreateEntries'

// Discarding goes back to the published version, which a transcript never has.
const HIDDEN = ['publish', 'schedule', 'duplicate', 'discardChanges']

/**
 * Drafts can't be read without signing in, even on a public dataset. Transcripts rely on that, so
 * every way to publish one is removed. The studio makes the first action the main button.
 */
export const transcriptActions = (actions: DocumentActionComponent[]) => [
  CreateEntries,
  CreateAgain,
  ReadAgain,
  ...actions.filter(({action}) => !action || !HIDDEN.includes(action)),
]
