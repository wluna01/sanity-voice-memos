import {PublishIcon} from '@sanity/icons/Publish'
import {useToast} from '@sanity/ui/toast'
import {useState} from 'react'
import {type DocumentActionComponent, type SanityDocument, useClient} from 'sanity'
import {collectDrafts, toPublished} from './linkedDrafts'

/**
 * Publishes an entry together with the new activity, people and so on that it links to.
 * The standard button would ask for each of those to be opened and published first.
 */
export const PublishWithLinked: DocumentActionComponent = ({id, draft, onComplete}) => {
  const client = useClient({apiVersion: '2025-02-19'})
  const toast = useToast()
  const [publishing, setPublishing] = useState(false)

  const publish = async () => {
    if (!draft) return
    setPublishing(true)
    try {
      // The open form can be a moment ahead of the server, so this entry comes from the form.
      const drafts = await collectDrafts(id, async (draftId) =>
        draftId === draft._id
          ? draft
          : client.fetch<SanityDocument | null>(
              '*[_id == $draftId][0]',
              {draftId},
              {perspective: 'raw'},
            ),
      )
      const transaction = client.transaction()
      for (const doc of drafts) transaction.createOrReplace(toPublished(doc)).delete(doc._id)
      await transaction.commit()
      const others = drafts.length - 1
      toast.push({
        status: 'success',
        title: others > 0 ? `Published, with ${others} linked` : 'Published',
      })
    } catch (error) {
      toast.push({
        status: 'error',
        title: 'Not published',
        description: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setPublishing(false)
      onComplete()
    }
  }

  return {
    label: publishing ? 'Publishing…' : 'Publish',
    icon: PublishIcon,
    tone: 'primary',
    disabled: !draft || publishing,
    title: draft ? 'Also publishes anything new that this links to' : 'Nothing to publish',
    shortcut: 'Ctrl+Alt+P',
    onHandle: publish,
  }
}
PublishWithLinked.action = 'publish'
