import {Card, Stack, Text} from '@sanity/ui'
import {useEffect, useState} from 'react'
import {type DecorationMember, getPublishedId, useClient, useFormValue} from 'sanity'
import {IntentLink} from 'sanity/router'

interface Linked {
  _id: string
  title?: string
  date?: string
  progress?: string
  year?: number
  thoughts?: string
}

// Looked up from the links that already exist, so nothing has to be stored or kept in step.
const LINKED = `*[_type == $type && references($id)] | order(date desc, title asc) {
  _id, "title": coalesce(media->title, title), date, progress, year, "thoughts": pt::text(thoughts)
}`

const PROGRESS: Record<string, string> = {
  mentioned: 'Mentioned',
  started: 'Started',
  ongoing: 'Partway through',
  finished: 'Finished',
}

const shorten = (text: string) => (text.length > 140 ? `${text.slice(0, 140).trimEnd()}…` : text)

function LinkedList({type, title}: {type: 'session' | 'media'; title: string}) {
  const client = useClient({apiVersion: '2025-02-19'})
  const documentId = useFormValue(['_id']) as string | undefined
  const parent = useFormValue(['_type'])
  const id = documentId && getPublishedId(documentId)
  const [loaded, setLoaded] = useState<{id: string; items: Linked[] | null}>()

  useEffect(() => {
    if (!id) return undefined
    const params = {type, id}
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = () =>
      client.fetch<Linked[]>(LINKED, params, {perspective: 'drafts'}).then(
        (items) => !stopped && setLoaded({id, items}),
        () => !stopped && setLoaded({id, items: null}),
      )
    void load()
    const changes = client
      .listen('*[_type == $type && references($id)]', params, {
        includeResult: false,
        visibility: 'query',
      })
      .subscribe({
        next: () => {
          // One save can touch several documents.
          clearTimeout(timer)
          timer = setTimeout(load, 300)
        },
        // The list stays as it was, and is fresh again when the form is next opened.
        error: () => undefined,
      })
    return () => {
      stopped = true
      clearTimeout(timer)
      changes.unsubscribe()
    }
  }, [client, id, type])

  const current = loaded && loaded.id === id ? loaded : undefined
  const items = current?.items
  return (
    <Stack gap={3}>
      <Text size={1} weight="medium">
        {items?.length ? `${title} (${items.length})` : title}
      </Text>
      {!items?.length && (
        <Text size={1} muted>
          {!current ? 'Loading…' : items ? 'None yet' : 'Could not be loaded. Reload the page.'}
        </Text>
      )}
      {items?.map((item) => (
        <Card
          key={item._id}
          as={IntentLink}
          intent="edit"
          params={{id: getPublishedId(item._id), type}}
          data-as="a"
          border
          radius={2}
          padding={3}
        >
          <Stack gap={3}>
            <Text size={1} weight="medium">
              {[
                // On the activity itself, its own name would only repeat.
                parent !== 'media' && item.title,
                item.date,
                item.progress && PROGRESS[item.progress],
                item.year,
              ]
                .filter(Boolean)
                .join(' · ') || 'No date'}
            </Text>
            {item.thoughts && (
              <Text size={1} muted>
                {shorten(item.thoughts)}
              </Text>
            )}
          </Stack>
        </Card>
      ))}
    </Stack>
  )
}

/** Adds a live list to the end of a form, of the entries or activities that link to the document. */
export const linkedList = (type: 'session' | 'media', title: string): DecorationMember => ({
  kind: 'decoration',
  key: `linked-${type}`,
  component: <LinkedList type={type} title={title} />,
})
