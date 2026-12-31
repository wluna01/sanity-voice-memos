import {createClient} from '@sanity/client'
import {documentEventHandler} from '@sanity/functions'
import {fillDetails} from './lookup'
import {processTranscript} from './process'

export const handler = documentEventHandler<{_id: string; _type: string}>(async ({context, event}) => {
  const client = createClient({
    ...context.clientOptions,
    // Agent Actions are experimental and only available on the vX API version.
    apiVersion: 'vX',
    useCdn: false,
    perspective: 'raw',
  })
  const {_id, _type} = event.data
  await (_type === 'transcript' ? processTranscript : fillDetails)(client, _id)
})
