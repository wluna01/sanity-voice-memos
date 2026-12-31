import {UsersIcon} from '@sanity/icons/Users'
import {defineField, defineType} from 'sanity'

export const creator = defineType({
  name: 'creator',
  title: 'Creator',
  type: 'document',
  icon: UsersIcon,
  description: 'A director, author, studio or anyone else who makes things.',
  fields: [defineField({name: 'name', type: 'string', validation: (rule) => rule.required()})],
})
