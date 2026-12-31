import {TagIcon} from '@sanity/icons/Tag'
import {defineField, defineType} from 'sanity'

export const category = defineType({
  name: 'category',
  title: 'Category',
  type: 'document',
  // The name already shows above the form and in its own field.
  __experimental_formPreviewTitle: false,
  icon: TagIcon,
  description: 'What sort of thing an activity is, such as Film or Museum.',
  fields: [
    defineField({name: 'name', type: 'string', validation: (rule) => rule.required()}),
    defineField({
      name: 'sittings',
      title: 'How it is usually done',
      type: 'string',
      options: {
        layout: 'radio',
        list: [
          {value: 'one', title: 'In one go, like a film or a dinner'},
          {value: 'several', title: 'Over several sittings, like a book, a video game or the gym'},
          {value: 'episodes', title: 'In episodes, like a TV show'},
        ],
      },
      initialValue: 'one',
    }),
    defineField({
      name: 'madeBy',
      title: 'Who makes it',
      type: 'string',
      description:
        'Such as director or author. Leave empty if that makes no sense, as for a restaurant.',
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
  preview: {select: {title: 'name'}},
})
