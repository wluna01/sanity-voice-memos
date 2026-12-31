import {TagIcon} from '@sanity/icons/Tag'
import {defineField, defineType} from 'sanity'

export const category = defineType({
  name: 'category',
  title: 'Category',
  type: 'document',
  icon: TagIcon,
  description: 'What sort of thing an activity is, such as Film or Museum.',
  fields: [
    defineField({name: 'name', type: 'string', validation: (rule) => rule.required()}),
    defineField({
      name: 'parent',
      title: 'Part of',
      type: 'reference',
      to: [{type: 'category'}],
      description:
        'Optional. Leave empty for a main category. “Art gallery” could be part of Museum, and would count towards it.',
      options: {
        disableNew: true,
        // One level only, so totals and settings always come from the main category.
        filter: ({document}) => ({
          filter: '!defined(parent) && !(_id in [$id, "drafts." + $id])',
          params: {id: document._id.replace(/^drafts\./, '')},
        }),
      },
    }),
    defineField({
      name: 'sittings',
      title: 'How it is usually done',
      type: 'string',
      options: {
        layout: 'radio',
        list: [
          {value: 'one', title: 'In one go, like a film or a dinner'},
          {value: 'several', title: 'Over several sittings, like a book'},
          {value: 'episodes', title: 'In episodes, like a TV show'},
        ],
      },
      initialValue: 'one',
      hidden: ({document}) => !!document?.parent,
    }),
    defineField({
      name: 'madeBy',
      title: 'Who makes it',
      type: 'string',
      description:
        'Such as director or author. Leave empty if that makes no sense, as for a restaurant.',
      hidden: ({document}) => !!document?.parent,
    }),
    defineField({
      name: 'firstSeen',
      title: 'First used',
      type: 'datetime',
      description: 'Kept so that the growth of your categories can be charted later.',
      initialValue: () => new Date().toISOString(),
      readOnly: true,
      hidden: ({value}) => !value,
    }),
  ],
  orderings: [{name: 'name', title: 'Name', by: [{field: 'name', direction: 'asc'}]}],
  preview: {
    select: {title: 'name', parent: 'parent.name'},
    prepare: ({title, parent}) => ({title, subtitle: parent && `Part of ${parent}`}),
  },
})
