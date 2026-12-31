import {PinIcon} from '@sanity/icons/Pin'
import {defineField, defineType} from 'sanity'
import {lookupFields} from './lookupFields'
import {linkedList} from '../LinkedList'

const KINDS = [
  {value: 'city', title: 'City'},
  {value: 'neighborhood', title: 'Neighborhood'},
  {value: 'theater', title: 'Theater or cinema'},
  {value: 'venue', title: 'Music or event venue'},
  {value: 'museum', title: 'Museum or gallery'},
  {value: 'restaurant', title: 'Restaurant or café'},
  {value: 'bar', title: 'Bar'},
  {value: 'shop', title: 'Shop'},
  {value: 'park', title: 'Park or outdoors'},
  {value: 'home', title: 'Someone’s home'},
  {value: 'other', title: 'Other'},
]

export const location = defineType({
  name: 'location',
  title: 'Location',
  type: 'document',
  icon: PinIcon,
  renderMembers: (members) => [
    ...members,
    linkedList('session', 'Entries'),
    linkedList('media', 'Activities'),
  ],
  fields: [
    ...lookupFields,
    defineField({name: 'place', type: 'string', validation: (rule) => rule.required()}),
    defineField({name: 'kind', title: 'Kind of place', type: 'string', options: {list: KINDS}}),
    defineField({name: 'city', type: 'string', hidden: ({document}) => document?.kind === 'city'}),
    defineField({name: 'country', type: 'string'}),
    defineField({
      name: 'coordinates',
      type: 'geopoint',
      description: 'Not for private places, such as someone’s home.',
      hidden: ({document, value}) => document?.kind === 'home' && !value,
      validation: (rule) =>
        rule.custom((value, {document}) =>
          value && document?.kind === 'home' ? 'Leave this empty for someone’s home.' : true,
        ),
    }),
  ],
  preview: {
    select: {title: 'place', kind: 'kind', city: 'city'},
    prepare: ({title, kind, city}) => ({
      title,
      subtitle: [KINDS.find(({value}) => value === kind)?.title, city].filter(Boolean).join(' · '),
    }),
  },
})
