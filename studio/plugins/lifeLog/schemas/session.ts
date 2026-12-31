import {CalendarIcon} from '@sanity/icons/Calendar'
import {defineArrayMember, defineField, defineType} from 'sanity'
import {Notes} from '../Notes'

export const session = defineType({
  name: 'session',
  title: 'Entry',
  type: 'document',
  // The name already shows above the form and in its own field.
  __experimental_formPreviewTitle: false,
  icon: CalendarIcon,
  description: 'One time you did something. Watching a film twice makes two entries.',
  fieldsets: [
    {name: 'when', title: 'When', options: {columns: 2}},
    {name: 'who', title: 'Who and where', options: {columns: 2}},
    {name: 'more', title: 'More', options: {collapsible: true, collapsed: true, columns: 2}},
  ],
  fields: [
    defineField({
      name: 'reviewReasons',
      title: 'Still uncertain',
      type: 'array',
      of: [defineArrayMember({type: 'string'})],
      description: 'Cleared when you publish.',
      hidden: ({value}) => !value?.length,
      components: {input: Notes},
    }),
    defineField({
      name: 'media',
      title: 'Activity',
      type: 'reference',
      to: [{type: 'media'}],
      description: 'Leave empty for an occasion that isn’t about one thing.',
    }),
    // Only for an occasion with no activity. Otherwise the activity's own name is used.
    defineField({
      name: 'title',
      title: 'Occasion',
      type: 'string',
      description: 'A short name, such as “Dinner at home”.',
      hidden: ({document}) => !!document?.media,
      validation: (rule) =>
        rule.custom(
          (value, {document}) =>
            !!document?.media || !!value || 'Pick an activity or name the occasion.',
        ),
    }),
    defineField({
      name: 'date',
      type: 'date',
      fieldset: 'when',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'progress',
      fieldset: 'when',
      type: 'string',
      options: {
        list: [
          {value: 'mentioned', title: 'Only mentioned'},
          {value: 'started', title: 'Started'},
          {value: 'ongoing', title: 'Partway through'},
          {value: 'finished', title: 'Finished'},
        ],
      },
    }),
    defineField({
      name: 'thoughts',
      type: 'thoughts',
    }),
    defineField({
      name: 'people',
      fieldset: 'who',
      type: 'array',
      of: [defineArrayMember({type: 'reference', to: [{type: 'person'}]})],
      validation: (rule) => rule.unique(),
    }),
    defineField({
      name: 'location',
      type: 'reference',
      fieldset: 'who',
      to: [{type: 'location'}],
    }),
    defineField({
      name: 'minutes',
      fieldset: 'more',
      type: 'number',
      description:
        'Only if you know it. Leave empty otherwise, and the time can be estimated from the activity.',
      validation: (rule) => rule.integer().positive(),
    }),
    defineField({
      name: 'episodes',
      fieldset: 'more',
      type: 'number',
      description: 'For shows: how many episodes.',
      validation: (rule) => rule.integer().positive(),
    }),
    defineField({
      name: 'thoughtsByAi',
      fieldset: 'more',
      title: 'Summary written by AI',
      type: 'boolean',
      description: 'The quotes are checked against the transcript. The words around them are not.',
      readOnly: true,
      hidden: ({value}) => !value,
    }),
    defineField({
      name: 'transcript',
      fieldset: 'more',
      title: 'From transcript',
      type: 'reference',
      to: [{type: 'transcript'}],
      // Weak, because transcripts are never published.
      weak: true,
      readOnly: true,
      hidden: ({value}) => !value,
    }),
  ],
  orderings: [{name: 'date', title: 'Newest', by: [{field: 'date', direction: 'desc'}]}],
  preview: {
    select: {
      title: 'title',
      activity: 'media.title',
      date: 'date',
      category: 'media.category.name',
      media: 'media.cover',
    },
    prepare: ({title, activity, date, category, media}) => ({
      title: activity ?? title,
      media,
      subtitle: [date, category].filter(Boolean).join(' · '),
    }),
  },
})
