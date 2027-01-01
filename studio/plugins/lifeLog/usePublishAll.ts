import {CheckmarkIcon} from '@sanity/icons/Checkmark'
import {PublishIcon} from '@sanity/icons/Publish'
import {useToast} from '@sanity/ui/toast'
import {useEffect, useState} from 'react'
import {type DocumentActionDescription, type SanityDocument, useClient} from 'sanity'
import {publishDrafts} from './linkedDrafts'

/** The main button of a transcript whose entries were created: publishes all of them at once. */
export function usePublishAll(transcript: SanityDocument | null): DocumentActionDescription {
  const client = useClient({apiVersion: '2025-02-19'})
  const toast = useToast()
  const [publishing, setPublishing] = useState(false)
  const [loaded, setLoaded] = useState<{key: string; drafts: string[]}>()
  const entries = (transcript?.entries ?? []) as {_ref: string}[]
  const key = entries.map(({_ref}) => _ref).join(' ')

  // Entries can also be published or deleted one by one, so this keeps up with them.
  useEffect(() => {
    if (!key) return undefined
    const params = {ids: key.split(' ').map((id) => `drafts.${id}`)}
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = () =>
      client.fetch<string[]>('*[_id in $ids]._id', params, {perspective: 'raw'}).then(
        (drafts) => !stopped && setLoaded({key, drafts}),
        () => undefined,
      )
    void load()
    const changes = client
      .listen('*[_id in $ids]', params, {includeResult: false, visibility: 'query'})
      .subscribe({
        next: () => {
          clearTimeout(timer)
          timer = setTimeout(load, 300)
        },
        error: () => undefined,
      })
    return () => {
      stopped = true
      clearTimeout(timer)
      changes.unsubscribe()
    }
  }, [client, key])

  const drafts = loaded?.key === key ? loaded.drafts : []
  const count = drafts.length
  const entriesText = count === 1 ? '1 entry' : `${count} entries`

  const publish = async () => {
    setPublishing(true)
    try {
      await publishDrafts(
        client,
        drafts.map((id) => id.replace('drafts.', '')),
      )
      setLoaded({key, drafts: []})
      toast.push({status: 'success', title: `Published ${entriesText}`})
    } catch (error) {
      toast.push({
        status: 'error',
        title: 'Nothing was published',
        description: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setPublishing(false)
    }
  }

  if (publishing) return {label: 'Publishing…', icon: PublishIcon, disabled: true}
  if (!count) {
    return {
      label: loaded?.key === key ? 'Entries published' : 'Entries created',
      icon: CheckmarkIcon,
      disabled: true,
      title: 'They are listed under “Entries from this memo”.',
    }
  }
  return {
    label: `Publish ${entriesText}`,
    icon: PublishIcon,
    tone: 'primary',
    title:
      'Publishes every entry from this memo that is still a draft. The transcript stays private.',
    onHandle: publish,
  }
}
