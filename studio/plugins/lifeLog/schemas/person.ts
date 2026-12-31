import {UserIcon} from '@sanity/icons/User'
import {defineArrayMember, defineField, defineType} from 'sanity'
import {displayName} from '../names'

export const person = defineType({
  name: 'person',
  title: 'Person',
  type: 'document',
  icon: UserIcon,
  description: 'Someone you do things with.',
  fields: [
    defineField({name: 'firstName', type: 'string', validation: (rule) => rule.required()}),
    defineField({name: 'lastName', type: 'string'}),
    defineField({
      name: 'context',
      title: 'How I know them',
      type: 'text',
      rows: 2,
      description: 'Such as “from pickleball”. Tells apart two people with the same name.',
    }),
    defineField({
      name: 'otherSpellings',
      type: 'array',
      of: [defineArrayMember({type: 'string'})],
      options: {layout: 'tags'},
      description: 'Nicknames, and ways the transcription gets the name wrong.',
      validation: (rule) => rule.unique(),
    }),
  ],
  orderings: [
    {name: 'firstName', title: 'First name', by: [{field: 'firstName', direction: 'asc'}]},
  ],
  preview: {
    select: {firstName: 'firstName', lastName: 'lastName', context: 'context'},
    prepare: ({firstName, lastName, context}) => ({
      title: displayName({firstName, lastName}),
      subtitle: context,
    }),
  },
})
