import {createClient} from '@sanity/client'
import {documentEventHandler} from '@sanity/functions'
import {processTranscript} from './process'

export const handler = documentEventHandler<{_id: string}>(async ({context, event}) => {
  const client = createClient({
    ...context.clientOptions,
    // Agent Actions are experimental and only available on the vX API version.
    apiVersion: 'vX',
    useCdn: false,
    perspective: 'raw',
  })
  await processTranscript(client, event.data._id)
})
