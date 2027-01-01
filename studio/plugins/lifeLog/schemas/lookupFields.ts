import {defineArrayMember, defineField} from 'sanity'
import {Note} from '../Notes'

/** Closed until you want to know where the details came from. */
export const lookupFieldset = {
  name: 'lookup',
  title: 'Where the details came from',
  options: {collapsible: true, collapsed: true},
}

/** Goes first in the form, so that a lookup that was cut short is not mistaken for one that found nothing. */
export const lookupNoteField = defineField({
  name: 'lookupNote',
  title: 'Some details are missing',
  type: 'string',
  readOnly: true,
  hidden: ({value}) => !value,
  components: {input: Note},
})

/** Says which details were looked up, and where. Shared by activities and locations. */
export const lookupFields = [
  defineField({
    name: 'filledIn',
    fieldset: 'lookup',
    title: 'Filled in for you',
    type: 'array',
    of: [defineArrayMember({type: 'string'})],
    options: {layout: 'tags'},
    description:
      '“AI” means from its memory, without looking it up. Remove one once you have checked it.',
    hidden: ({value}) => !value?.length,
  }),
  defineField({
    name: 'lookup',
    fieldset: 'lookup',
    type: 'string',
    description: 'Set by the Fill in details button and the function that answers it.',
    options: {list: ['wanted', 'running', 'done', 'error']},
    readOnly: true,
    hidden: true,
  }),
]
