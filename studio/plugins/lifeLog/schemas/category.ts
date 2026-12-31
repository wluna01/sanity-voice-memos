import {TagIcon} from '@sanity/icons/Tag'
import {defineField, defineType} from 'sanity'
import {MEDIA_TYPES, mediaTypeTitle} from '../mediaTypes'

export const category = defineType({
  name: 'category',
  title: 'Category',
  type: 'document',
  icon: TagIcon,
  description: 'A finer label under one type, such as “art gallery” under Museum.',
  fields: [
    defineField({name: 'name', type: 'string', validation: (rule) => rule.required()}),
    defineField({
      name: 'parentType',
      title: 'Under',
      type: 'string',
      options: {list: MEDIA_TYPES},
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'firstSeen',
      title: 'First used',
      type: 'datetime',
      description: 'Kept so that the growth of your categories can be charted later.',
      initialValue: () => new Date().toISOString(),
      readOnly: true,
    }),
  ],
  preview: {
    select: {title: 'name', parentType: 'parentType'},
    prepare: ({title, parentType}) => ({title, subtitle: mediaTypeTitle(parentType)}),
  },
})
