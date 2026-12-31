import {DocumentTextIcon} from '@sanity/icons/DocumentText'
import {defineArrayMember, defineField, defineType} from 'sanity'

const STATUS_LABELS: Record<string, string> = {
  ready: 'Ready',
  processing: 'Reading…',
  done: 'Done',
  error: 'Failed',
}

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
    defineField({
      name: 'status',
      type: 'string',
      description: 'Choose Ready to have the entries drafted. This usually takes under a minute.',
      options: {
        layout: 'radio',
        list: [
          {value: 'new', title: 'Not yet'},
          {value: 'ready', title: 'Ready'},
          {value: 'processing', title: 'Reading…'},
          {value: 'done', title: 'Done'},
          {value: 'error', title: 'Failed'},
        ],
      },
      initialValue: 'new',
    }),
    defineField({
      name: 'error',
      title: 'What went wrong',
      type: 'string',
      description: 'Fix this, then choose Ready again.',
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
    select: {date: 'recordedOn', text: 'text', status: 'status'},
    prepare: ({date, text, status}) => ({
      title: text ? String(text).slice(0, 80) : 'Empty transcript',
      subtitle: [date, STATUS_LABELS[status]].filter(Boolean).join(' · '),
    }),
  },
})
