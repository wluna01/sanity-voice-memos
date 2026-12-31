import {CalendarIcon} from '@sanity/icons/Calendar'
import {defineArrayMember, defineField, defineType} from 'sanity'

export const session = defineType({
  name: 'session',
  title: 'Entry',
  type: 'document',
  icon: CalendarIcon,
  description: 'One time you did something. Watching a film twice makes two entries.',
  fields: [
    defineField({
      name: 'reviewReasons',
      title: 'Check before publishing',
      type: 'array',
      of: [defineArrayMember({type: 'string'})],
      description: 'Cleared when you publish.',
      hidden: ({value}) => !value?.length,
    }),
    defineField({name: 'title', type: 'string', validation: (rule) => rule.required()}),
    defineField({
      name: 'media',
      title: 'What it was',
      type: 'reference',
      to: [{type: 'media'}],
      description: 'Leave empty for an occasion with no particular film, place or activity.',
    }),
    defineField({name: 'date', type: 'date', validation: (rule) => rule.required()}),
    defineField({
      name: 'progress',
      type: 'string',
      description:
        'For books, shows, games and other things that take several sittings. Where you were with it on this date.',
      options: {
        layout: 'radio',
        direction: 'horizontal',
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
      description: 'How you felt at the time. Your exact words from the memo are marked as quotes.',
    }),
    defineField({
      name: 'thoughtsByAi',
      title: 'Summary written by AI',
      type: 'boolean',
      description: 'The quotes are checked against the transcript. The words around them are not.',
      readOnly: true,
      hidden: ({value}) => !value,
    }),
    defineField({
      name: 'minutes',
      type: 'number',
      description:
        'Only if you know it. Leave empty otherwise, and the time can be estimated from the activity.',
      validation: (rule) => rule.integer().positive(),
    }),
    defineField({
      name: 'episodes',
      type: 'number',
      description: 'For shows: how many episodes.',
      validation: (rule) => rule.integer().positive(),
    }),
    defineField({
      name: 'isDateOut',
      title: 'This was a date',
      type: 'boolean',
      initialValue: false,
    }),
    defineField({
      name: 'people',
      type: 'array',
      of: [defineArrayMember({type: 'reference', to: [{type: 'person'}]})],
      validation: (rule) => rule.unique(),
    }),
    defineField({name: 'location', type: 'reference', to: [{type: 'location'}]}),
    defineField({
      name: 'photos',
      type: 'array',
      of: [defineArrayMember({type: 'image'})],
      description: 'Anyone who has a photo’s web address can open it, even without signing in.',
    }),
    defineField({
      name: 'transcript',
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
    select: {title: 'title', date: 'date', category: 'media.category.name', isDateOut: 'isDateOut'},
    prepare: ({title, date, category, isDateOut}) => ({
      title,
      subtitle: [date, category, isDateOut && 'Date'].filter(Boolean).join(' · '),
    }),
  },
})
