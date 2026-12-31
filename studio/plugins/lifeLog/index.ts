import {definePlugin} from 'sanity'
import {structureTool} from 'sanity/structure'
import {FillDetails} from './FillDetails'
import {PublishWithLinked} from './PublishWithLinked'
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
    actions: (actions, {schemaType}) => {
      if (schemaType === 'transcript') return transcriptActions(actions)
      if (!['session', 'media', 'location'].includes(schemaType)) return actions
      const [publish, ...others] = actions.map((action) =>
        action.action === 'publish' ? PublishWithLinked : action,
      )
      return schemaType === 'session' ? [publish, ...others] : [publish, FillDetails, ...others]
    },
  },
})
