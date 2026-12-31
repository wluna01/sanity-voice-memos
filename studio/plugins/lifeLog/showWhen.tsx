import {useEffect, useState} from 'react'
import {type FieldProps, useClient, useFormValue} from 'sanity'

export interface CategorySettings {
  sittings: 'one' | 'several' | 'episodes'
  madeBy: string | null
}

const SETTINGS = `*[_id in [$id, "drafts." + $id]][0]{
  "sittings": coalesce(sittings, "one"),
  madeBy
}`

function useCategorySettings(): CategorySettings | null {
  const client = useClient({apiVersion: '2025-02-19'})
  const category = useFormValue(['category']) as {_ref?: string} | undefined
  const id = category?._ref
  const [loaded, setLoaded] = useState<{id: string; settings: CategorySettings | null}>()

  useEffect(() => {
    if (!id) return undefined
    const request = client.observable
      .fetch<CategorySettings | null>(SETTINGS, {id}, {perspective: 'drafts'})
      .subscribe({
        next: (settings) => setLoaded({id, settings}),
        // Showing no extra fields is fine; they return when the form is next opened.
        error: () => setLoaded({id, settings: null}),
      })
    return () => request.unsubscribe()
  }, [client, id])

  return loaded && loaded.id === id ? loaded.settings : null
}

/** Shows a field only for categories it makes sense for. A field that is filled in always shows. */
export const showWhen = (test: (settings: CategorySettings) => boolean) =>
  function FieldForCategory(props: FieldProps) {
    const settings = useCategorySettings()
    const filled = props.value !== undefined
    return filled || (settings && test(settings)) ? props.renderDefault(props) : null
  }
