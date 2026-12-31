import {PinIcon} from '@sanity/icons/Pin'
import {UserIcon} from '@sanity/icons/User'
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

export const person = defineType({
  name: 'person',
  title: 'Person',
  type: 'document',
  icon: UserIcon,
  description: 'Someone you do things with.',
  fields: [defineField({name: 'name', type: 'string', validation: (rule) => rule.required()})],
})

export const location = defineType({
  name: 'location',
  title: 'Location',
  type: 'document',
  icon: PinIcon,
  fields: [defineField({name: 'place', type: 'string', validation: (rule) => rule.required()})],
  preview: {select: {title: 'place'}},
})
