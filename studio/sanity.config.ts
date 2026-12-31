import {defineConfig} from 'sanity'
import {visionTool} from '@sanity/vision'
import {lifeLog} from './plugins/lifeLog'

declare const process: {env: Record<string, string | undefined>}

export default defineConfig({
  name: 'default',
  title: 'voice-memos',

  projectId: 'dkayagnk',
  // Set to look at another dataset, such as a trial import.
  dataset: process.env.SANITY_STUDIO_DATASET || 'production',

  plugins: [lifeLog(), visionTool()],

  // Paid features, and further ways to publish a transcript. The studio doesn't use either.
  scheduledDrafts: {enabled: false},
  releases: {enabled: false},
})
