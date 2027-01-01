import {DocumentTextIcon} from '@sanity/icons/DocumentText'
import {defineArrayMember, defineField, defineType} from 'sanity'
import {Findings} from '../Findings'
import {shortDate} from '../shortDate'
import {StatedDate} from '../StatedDate'

const STATUS_LABELS: Record<string, string> = {
  read: 'Reading…',
  reading: 'Reading…',
  readError: 'Failed',
  check: 'Ready for you to check',
  ready: 'Creating entries…',
  processing: 'Creating entries…',
  done: 'Entries created',
  error: 'Failed',
}

export const transcript = defineType({
  name: 'transcript',
  title: 'Transcript',
  type: 'document',
  // The name already shows above the form and in its own field.
  __experimental_formPreviewTitle: false,
  icon: DocumentTextIcon,
  description:
    'A pasted voice memo. Always stays a draft, so it can never be read without signing in.',
  fields: [
    defineField({
      name: 'entries',
      title: 'Entries from this memo',
      type: 'array',
      description: 'Look through what I wrote for each one, then publish them all at once.',
      of: [defineArrayMember({type: 'reference', to: [{type: 'session'}], weak: true})],
      readOnly: true,
      hidden: ({document}) => document?.status !== 'done',
    }),
    defineField({
      name: 'statedDate',
      title: 'The memo gives another date',
      type: 'date',
      readOnly: true,
      hidden: ({document, value}) =>
        !value ||
        value === document?.recordedOn ||
        (document?.status !== 'check' && document?.status !== 'error'),
      components: {input: StatedDate},
    }),
    defineField({
      name: 'findings',
      title: 'What I understood',
      type: 'array',
      description:
        'Nothing has been created yet. Check what is right, use the pencil to say what should change, and the X to leave something out. Anything you don’t mark counts as right. Then press Create entries, which uses your answers.',
      of: [
        defineArrayMember({
          name: 'finding',
          type: 'object',
          fields: [
            defineField({
              name: 'kind',
              type: 'string',
              options: {list: ['work', 'person', 'place', 'assumption']},
            }),
            defineField({name: 'text', type: 'string'}),
            defineField({name: 'detail', type: 'string'}),
            defineField({name: 'date', type: 'date'}),
            defineField({
              name: 'verdict',
              type: 'string',
              options: {list: ['right', 'fix', 'wrong']},
            }),
            defineField({name: 'correction', type: 'text'}),
          ],
        }),
      ],
      hidden: ({document, value}) => !value?.length || document?.status === 'done',
      components: {input: Findings},
    }),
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
      description: 'Set by the main button and the function that answers it.',
      options: {
        list: [
          'new',
          'read',
          'reading',
          'readError',
          'check',
          'ready',
          'processing',
          'done',
          'error',
        ],
      },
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
    // The AI's answer, kept so that creating the entries uses exactly what was checked.
    defineField({name: 'reading', type: 'text', readOnly: true, hidden: true}),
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
