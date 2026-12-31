import {EyeOpenIcon} from '@sanity/icons/EyeOpen'
import type {StructureResolver} from 'sanity/structure'

export const structure: StructureResolver = (S) =>
  S.list()
    .title('Life log')
    .items([
      S.documentTypeListItem('transcript').title('Transcripts'),
      S.listItem()
        .id('to-review')
        .title('To review')
        .icon(EyeOpenIcon)
        .child(
          S.documentList()
            .id('to-review')
            .title('To review')
            .schemaType('session')
            .apiVersion('2025-02-19')
            .filter('_type == "session" && _id in path("drafts.**")')
            .defaultOrdering([{field: 'date', direction: 'desc'}]),
        ),
      S.documentTypeListItem('session').title('Entries'),
      S.divider(),
      S.documentTypeListItem('media').title('Activities'),
      S.documentTypeListItem('category').title('Categories'),
      S.documentTypeListItem('creator').title('Creators'),
      S.documentTypeListItem('person').title('People'),
      S.documentTypeListItem('location').title('Locations'),
    ])
