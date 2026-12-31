import {defineArrayMember, defineField} from 'sanity'

/** Says which details were looked up, and where. Shared by activities and locations. */
export const lookupFields = [
  defineField({
    name: 'filledIn',
    title: 'Filled in for you',
    type: 'array',
    of: [defineArrayMember({type: 'string'})],
    options: {layout: 'tags'},
    description:
      '“AI” means from its memory, without looking it up. Remove one once you have checked it.',
    hidden: ({value}) => !value?.length,
  }),
  defineField({
    name: 'lookupNote',
    title: 'Not filled in',
    type: 'string',
    description: 'Cleared when you publish.',
    readOnly: true,
    hidden: ({value}) => !value,
  }),
  defineField({
    name: 'lookup',
    type: 'string',
    description: 'Set by the Fill in details button and the function that answers it.',
    options: {list: ['wanted', 'running', 'done', 'error']},
    readOnly: true,
    hidden: true,
  }),
]
