import {DocumentTextIcon} from '@sanity/icons/DocumentText'
import {defineArrayMember, defineField, defineType} from 'sanity'

const STATUS_LABELS: Record<string, string> = {
  ready: 'Creating entries…',
  processing: 'Creating entries…',
  done: 'Entries created',
  error: 'Failed',
}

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
      description:
        'Optional. Filled in from the entries once they are created, unless you write your own.',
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
    defineField({
      name: 'status',
      type: 'string',
      description: 'Set by the Create entries button and the function that answers it.',
      options: {list: ['new', 'ready', 'processing', 'done', 'error']},
      initialValue: 'new',
      readOnly: true,
      hidden: true,
    }),
    defineField({
      name: 'error',
      title: 'What went wrong',
      type: 'string',
      description: 'Fix this, then try again.',
      readOnly: true,
      hidden: ({value}) => !value,
    }),
    defineField({
      name: 'entries',
      title: 'Entries from this memo',
      type: 'array',
      of: [defineArrayMember({type: 'reference', to: [{type: 'session'}], weak: true})],
      readOnly: true,
      hidden: ({document}) => document?.status !== 'done',
    }),
    defineField({name: 'processedAt', type: 'datetime', readOnly: true, hidden: true}),
  ],
  orderings: [
    {name: 'recordedOn', title: 'Newest recording', by: [{field: 'recordedOn', direction: 'desc'}]},
  ],
  preview: {
    select: {title: 'title', date: 'recordedOn', status: 'status'},
    prepare: ({title, date, status}) => ({
      title: title || (date ? `Memo, ${shortDate(date)}` : 'Undated memo'),
      subtitle: [date, STATUS_LABELS[status]].filter(Boolean).join(' · '),
    }),
  },
})
