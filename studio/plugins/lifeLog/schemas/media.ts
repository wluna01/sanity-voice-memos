import {PlayIcon} from '@sanity/icons/Play'
import {defineArrayMember, defineField, defineType} from 'sanity'
import {displayName} from '../names'
import {showWhen} from '../showWhen'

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
      name: 'category',
      type: 'reference',
      to: [{type: 'category'}],
      description:
        'Pick one, or create your own. It decides which of the details below are asked for.',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'year',
      title: 'Year released',
      type: 'number',
      components: {field: showWhen(({madeBy}) => !!madeBy)},
      validation: (rule) => rule.integer().positive(),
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
  ],
  preview: {
    select: {title: 'title', category: 'category.name', year: 'year'},
    prepare: ({title, category, year}) => ({
      title,
      subtitle: [category, year].filter(Boolean).join(' · '),
    }),
  },
})
