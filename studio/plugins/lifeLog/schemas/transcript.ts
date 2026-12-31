import {DocumentTextIcon} from '@sanity/icons/DocumentText'
import {defineField, defineType} from 'sanity'

export const transcript = defineType({
  name: 'transcript',
  title: 'Transcript',
  type: 'document',
  icon: DocumentTextIcon,
  description:
    'A pasted voice memo. Always stays a draft, so it can never be read without signing in.',
  fields: [
    defineField({
      name: 'recordedOn',
      title: 'Recorded on',
      type: 'date',
      description: '“Yesterday” and “last Friday” are worked out from this date.',
      initialValue: () => new Date().toLocaleDateString('en-CA'),
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'text',
      title: 'Transcript',
      type: 'text',
      rows: 20,
      validation: (rule) => rule.required(),
    }),
  ],
  orderings: [
    {name: 'recordedOn', title: 'Newest recording', by: [{field: 'recordedOn', direction: 'desc'}]},
  ],
  preview: {
    select: {date: 'recordedOn', text: 'text'},
    prepare: ({date, text}) => ({
      title: text ? String(text).slice(0, 80) : 'Empty transcript',
      subtitle: date,
    }),
  },
})
