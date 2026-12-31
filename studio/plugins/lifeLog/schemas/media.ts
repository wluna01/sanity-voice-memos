import {PlayIcon} from '@sanity/icons/Play'
import {defineArrayMember, defineField, defineType} from 'sanity'
import {MEDIA_TYPES, mediaTypeTitle, TAKES_SEVERAL_SITTINGS} from '../mediaTypes'

export const media = defineType({
  name: 'media',
  title: 'Activity',
  type: 'document',
  icon: PlayIcon,
  description:
    'A film, game, museum or other thing. Details here are shared by every entry about it.',
  fields: [
    defineField({name: 'title', type: 'string', validation: (rule) => rule.required()}),
    defineField({
      name: 'type',
      type: 'string',
      options: {list: MEDIA_TYPES},
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'category',
      type: 'reference',
      to: [{type: 'category'}],
      options: {
        filter: ({document}) => ({
          filter: 'parentType == $type',
          params: {type: document.type ?? ''},
        }),
      },
    }),
    defineField({
      name: 'year',
      title: 'Year released',
      type: 'number',
      validation: (rule) => rule.integer().positive(),
    }),
    defineField({
      name: 'runtimeMinutes',
      title: 'Runtime in minutes',
      type: 'number',
      description: 'For a show, one typical episode.',
      validation: (rule) => rule.integer().positive(),
      hidden: ({document, value}) =>
        value === undefined && document?.type !== 'movie' && document?.type !== 'show',
    }),
    defineField({
      name: 'typicalMinutes',
      title: 'Typical minutes to finish',
      type: 'number',
      description:
        'The average time to read the whole book, finish the game or watch the whole show.',
      validation: (rule) => rule.integer().positive(),
      hidden: ({document, value}) =>
        value === undefined && !TAKES_SEVERAL_SITTINGS.includes(String(document?.type)),
    }),
    defineField({
      name: 'credits',
      type: 'array',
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
              options: {list: ['director', 'creator', 'author', 'developer', 'designer']},
              validation: (rule) => rule.required(),
            }),
          ],
          preview: {select: {title: 'creator.name', subtitle: 'role'}},
        }),
      ],
    }),
  ],
  preview: {
    select: {title: 'title', type: 'type', category: 'category.name', year: 'year'},
    prepare: ({title, type, category, year}) => ({
      title,
      subtitle: [mediaTypeTitle(type), category, year].filter(Boolean).join(' · '),
    }),
  },
})
