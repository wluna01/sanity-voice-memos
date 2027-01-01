import {PlayIcon} from '@sanity/icons/Play'
import {defineArrayMember, defineField, defineType} from 'sanity'
import {displayName} from '../names'
import {showWhen} from '../showWhen'
import {lookupFields, lookupFieldset, lookupNoteField} from './lookupFields'
import {linkedList} from '../LinkedList'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export const media = defineType({
  name: 'media',
  title: 'Activity',
  type: 'document',
  // The name already shows above the form and in its own field.
  __experimental_formPreviewTitle: false,
  icon: PlayIcon,
  description:
    'A film, game, museum or other thing. Details here are shared by every entry about it.',
  renderMembers: (members) => [...members, linkedList('session', 'Entries')],
  fieldsets: [{name: 'released', title: 'Released', options: {columns: 3}}, lookupFieldset],
  fields: [
    lookupNoteField,
    defineField({name: 'title', type: 'string', validation: (rule) => rule.required()}),
    defineField({
      name: 'category',
      type: 'reference',
      to: [{type: 'category'}],
      description:
        'Pick one, or create your own. It decides which of the details below are asked for.',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'location',
      type: 'reference',
      to: [{type: 'location'}],
      description: 'For something that stays in one place, like a restaurant.',
      components: {field: showWhen(({madeBy}) => !madeBy)},
    }),
    defineField({name: 'cover', type: 'image'}),
    defineField({
      name: 'credits',
      title: 'Made by',
      type: 'array',
      components: {field: showWhen(({madeBy}) => !!madeBy)},
      of: [
        defineArrayMember({
          name: 'credit',
          type: 'object',
          fields: [
            defineField({
              name: 'creator',
              type: 'reference',
              to: [{type: 'creator'}],
              validation: (rule) => rule.required(),
            }),
            defineField({
              name: 'role',
              type: 'string',
              description: 'Such as director or author.',
              validation: (rule) => rule.required(),
            }),
          ],
          preview: {
            select: {
              kind: 'creator.kind',
              firstName: 'creator.firstName',
              lastName: 'creator.lastName',
              name: 'creator.name',
              role: 'role',
            },
            prepare: ({kind, firstName, lastName, name, role}) => ({
              title: displayName(kind === 'group' ? {name} : {firstName, lastName}),
              subtitle: role,
            }),
          },
        }),
      ],
    }),
    defineField({
      name: 'year',
      fieldset: 'released',
      title: 'Year',
      type: 'number',
      components: {field: showWhen(({madeBy}) => !!madeBy)},
      validation: (rule) => rule.integer().positive(),
    }),
    // Separate from the year, because often only the year is known.
    defineField({
      name: 'month',
      fieldset: 'released',
      title: 'Month',
      type: 'number',
      options: {list: MONTHS.map((title, index) => ({title, value: index + 1}))},
      hidden: ({document, value}) => !document?.year && !value,
      validation: (rule) =>
        rule
          .integer()
          .min(1)
          .max(12)
          .custom((value, {document}) => !value || !!document?.year || 'Add the year too.'),
    }),
    defineField({
      name: 'day',
      fieldset: 'released',
      title: 'Day',
      type: 'number',
      hidden: ({document, value}) => !document?.month && !value,
      validation: (rule) =>
        rule
          .integer()
          .min(1)
          .max(31)
          .custom((value, {document}) => {
            if (!value) return true
            if (!document?.year || !document.month) return 'Add the year and month too.'
            const lastDay = new Date(Date.UTC(Number(document.year), Number(document.month), 0))
            return value <= lastDay.getUTCDate() || 'That month is shorter.'
          }),
    }),
    defineField({
      name: 'runtimeMinutes',
      title: 'Runtime in minutes',
      type: 'number',
      description: 'For something in episodes, one typical episode.',
      validation: (rule) => rule.integer().positive(),
      components: {
        field: showWhen(
          ({sittings, madeBy}) => sittings === 'episodes' || (sittings === 'one' && !!madeBy),
        ),
      },
    }),
    defineField({
      name: 'typicalMinutes',
      title: 'Typical minutes to finish',
      type: 'number',
      description:
        'The average time to read the whole book, finish the game or get through every episode. Leave empty for things that never finish, like the gym.',
      validation: (rule) => rule.integer().positive(),
      components: {field: showWhen(({sittings}) => sittings !== 'one')},
    }),
    defineField({name: 'description', type: 'text', rows: 3}),
    ...lookupFields,
  ],
  preview: {
    select: {title: 'title', category: 'category.name', year: 'year', media: 'cover'},
    prepare: ({title, category, year, media}) => ({
      title,
      media: media ?? PlayIcon,
      subtitle: [category, year].filter(Boolean).join(' · '),
    }),
  },
})
