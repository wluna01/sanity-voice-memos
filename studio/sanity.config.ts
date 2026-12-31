import {defineConfig} from 'sanity'
import {visionTool} from '@sanity/vision'
import {lifeLog} from './plugins/lifeLog'

export default defineConfig({
  name: 'default',
  title: 'voice-memos',

  projectId: 'dkayagnk',
  dataset: 'production',

  plugins: [lifeLog(), visionTool()],

  // Paid features, and further ways to publish a transcript. The studio doesn't use either.
  scheduledDrafts: {enabled: false},
  releases: {enabled: false},
})
