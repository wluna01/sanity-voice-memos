import {defineBlueprint, defineDocumentFunction} from '@sanity/blueprints'

export default defineBlueprint({
  resources: [
    defineDocumentFunction({
      name: 'process-transcript',
      src: './functions/process-transcript',
      // Two AI requests can take a while; the default limit is 10 seconds.
      timeout: 300,
      event: {
        on: ['create', 'update'],
        // Transcripts are never published, so the function has to listen to drafts.
        includeDrafts: true,
        filter: '_type == "transcript" && status == "ready"',
        projection: '{_id}',
        resource: {type: 'dataset', id: 'dkayagnk.production'},
      },
    }),
  ],
})
