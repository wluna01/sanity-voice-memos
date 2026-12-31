import {definePlugin} from 'sanity'
import {structureTool} from 'sanity/structure'
import {category} from './schemas/category'
import {media} from './schemas/media'
import {creator} from './schemas/creator'
import {location} from './schemas/location'
import {person} from './schemas/person'
import {session} from './schemas/session'
import {thoughts} from './schemas/thoughts'
import {transcript} from './schemas/transcript'
import {transcriptActions} from './transcriptActions'
import {structure} from './structure'

export const lifeLog = definePlugin({
  name: 'life-log',
  plugins: [structureTool({structure})],
  schema: {types: [transcript, session, media, category, creator, person, location, thoughts]},
  document: {
    actions: (actions, {schemaType}) =>
      schemaType === 'transcript' ? transcriptActions(actions) : actions,
  },
})
