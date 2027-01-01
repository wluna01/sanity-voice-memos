import {PinIcon} from '@sanity/icons/Pin'
import {defineField, defineType, getPublishedId} from 'sanity'
import {lookupFields, lookupFieldset, lookupNoteField} from './lookupFields'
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
  // The name already shows above the form and in its own field.
  __experimental_formPreviewTitle: false,
  icon: PinIcon,
  renderMembers: (members) => [
    ...members,
    linkedList('location', 'Places here'),
    linkedList('session', 'Entries'),
    linkedList('media', 'Activities'),
  ],
  fieldsets: [{name: 'where', title: 'Where', options: {columns: 2}}, lookupFieldset],
  fields: [
    lookupNoteField,
    defineField({name: 'place', type: 'string', validation: (rule) => rule.required()}),
    defineField({name: 'kind', title: 'Kind of place', type: 'string', options: {list: KINDS}}),
    defineField({
      name: 'within',
      title: 'Located in',
      type: 'reference',
      to: [{type: 'location'}],
      fieldset: 'where',
      description: 'The neighborhood, or the city if you don’t know it.',
      hidden: ({document, value}) => document?.kind === 'city' && !value,
      options: {
        // A neighborhood is only ever in a city, so places can't end up inside each other.
        filter: ({document}) => ({
          filter: '_type == "location" && kind in $kinds && !(_id in [$id, "drafts." + $id])',
          params: {
            // The neighborhood of someone's home stays out of it, like its position.
            kinds: ['neighborhood', 'home'].includes(String(document.kind))
              ? ['city']
              : ['city', 'neighborhood'],
            id: getPublishedId(document._id),
          },
        }),
      },
      validation: (rule) =>
        rule.custom((value, {document}) =>
          value && document?.kind === 'city' ? 'Leave this empty for a city.' : true,
        ),
    }),
    defineField({
      name: 'country',
      type: 'string',
      fieldset: 'where',
      // Everything in a city gets its country from there.
      hidden: ({document, value}) => document?.kind !== 'city' && !!document?.within && !value,
    }),
    defineField({
      name: 'city',
      type: 'string',
      fieldset: 'where',
      readOnly: true,
      hidden: ({value}) => !value,
      deprecated: {reason: 'Use “Located in” instead.'},
    }),
    defineField({
      name: 'coordinates',
      type: 'geopoint',
      options: {collapsible: true, collapsed: true, columns: 3},
      description: 'Not for private places, such as someone’s home.',
      hidden: ({document, value}) => document?.kind === 'home' && !value,
      validation: (rule) =>
        rule.custom((value, {document}) =>
          value && document?.kind === 'home' ? 'Leave this empty for someone’s home.' : true,
        ),
    }),
    ...lookupFields,
  ],
  preview: {
    select: {
      title: 'place',
      kind: 'kind',
      area: 'within.place',
      city: 'within.within.place',
      country: 'country',
    },
    prepare: ({title, kind, area, city, country}) => ({
      title,
      subtitle: [
        KINDS.find(({value}) => value === kind)?.title,
        [area, city].filter(Boolean).join(', ') || country,
      ]
        .filter(Boolean)
        .join(' · '),
    }),
  },
})
