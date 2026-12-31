import {UsersIcon} from '@sanity/icons/Users'
import {defineField, defineType, type SanityDocument} from 'sanity'
import {displayName} from '../names'

const isGroup = (document?: SanityDocument) => document?.kind === 'group'

export const creator = defineType({
  name: 'creator',
  title: 'Creator',
  type: 'document',
  icon: UsersIcon,
  description: 'A director, author, studio or anyone else who makes things.',
  fields: [
    defineField({
      name: 'kind',
      type: 'string',
      options: {
        layout: 'radio',
        direction: 'horizontal',
        list: [
          {value: 'person', title: 'One person'},
          {value: 'group', title: 'A band, studio or other group'},
        ],
      },
      initialValue: 'person',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'firstName',
      type: 'string',
      description: 'For someone known by a single name, put it here.',
      hidden: ({document}) => isGroup(document),
      validation: (rule) =>
        rule.custom((value, {document}) => isGroup(document) || !!value || 'Required'),
    }),
    defineField({
      name: 'lastName',
      type: 'string',
      hidden: ({document}) => isGroup(document),
    }),
    defineField({
      name: 'name',
      type: 'string',
      hidden: ({document}) => !isGroup(document),
      validation: (rule) =>
        rule.custom((value, {document}) => !isGroup(document) || !!value || 'Required'),
    }),
  ],
  orderings: [
    {
      name: 'name',
      title: 'Name',
      by: [
        {field: 'lastName', direction: 'asc'},
        {field: 'name', direction: 'asc'},
      ],
    },
  ],
  preview: {
    select: {kind: 'kind', firstName: 'firstName', lastName: 'lastName', name: 'name'},
    // Switching kind leaves the other name behind, so only the one that applies is used.
    prepare: ({kind, firstName, lastName, name}) => ({
      title: displayName(kind === 'group' ? {name} : {firstName, lastName}),
    }),
  },
})
