import type {StructureResolver} from 'sanity/structure'

export const structure: StructureResolver = (S) =>
  S.list()
    .title('Life log')
    .items([
      S.documentTypeListItem('transcript').title('Transcripts'),
      S.documentTypeListItem('session').title('Entries'),
      S.divider(),
      S.documentTypeListItem('media').title('Activities'),
      S.documentTypeListItem('category').title('Categories'),
      S.documentTypeListItem('creator').title('Creators'),
      S.documentTypeListItem('person').title('People'),
      S.documentTypeListItem('location').title('Locations'),
    ])
