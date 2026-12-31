import {DocumentTextIcon} from '@sanity/icons/DocumentText'
import {defineField, defineType} from 'sanity'

const shortDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

export const transcript = defineType({
  name: 'transcript',
  title: 'Transcript',
  type: 'document',
  icon: DocumentTextIcon,
  description:
    'A pasted voice memo. Always stays a draft, so it can never be read without signing in.',
  fields: [
    defineField({
      name: 'title',
      type: 'string',
      description: 'Optional. Without one, the recording date is shown.',
    }),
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
    select: {title: 'title', date: 'recordedOn'},
    prepare: ({title, date}) => ({
      title: title || (date ? `Memo, ${shortDate(date)}` : 'Undated memo'),
      subtitle: date,
    }),
  },
})
