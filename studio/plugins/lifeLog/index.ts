import {definePlugin} from 'sanity'
import {structureTool} from 'sanity/structure'
import {category} from './schemas/category'
import {media} from './schemas/media'
import {creator, location, person} from './schemas/names'
import {session} from './schemas/session'
import {thoughts} from './schemas/thoughts'
import {transcript} from './schemas/transcript'
import {structure} from './structure'

export const lifeLog = definePlugin({
  name: 'life-log',
  plugins: [structureTool({structure})],
  schema: {types: [transcript, session, media, category, creator, person, location, thoughts]},
  document: {
    // Drafts can't be read without signing in, even on a public dataset. Transcripts rely on that.
    actions: (actions, {schemaType}) =>
      schemaType === 'transcript'
        ? actions.filter(({action}) => action !== 'publish' && action !== 'schedule')
        : actions,
  },
})
