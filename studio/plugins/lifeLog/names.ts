import {defineField, type SanityDocument} from 'sanity'

type Named = {firstName?: string; lastName?: string; name?: string}

/** People have a first and last name. Groups, such as bands and studios, have one name. */
export const displayName = ({firstName, lastName, name}: Named) =>
  name || [firstName, lastName].filter(Boolean).join(' ') || 'Unnamed'

/** First and last name, shared by the types that can be a person. */
export const personNameFields = (isPerson: (document?: SanityDocument) => boolean = () => true) => [
  defineField({
    name: 'firstName',
    type: 'string',
    description: 'For someone known by a single name, put it here.',
    hidden: ({document}) => !isPerson(document),
    validation: (rule) =>
      rule.custom((value, {document}) => !isPerson(document) || !!value || 'Required'),
  }),
  defineField({
    name: 'lastName',
    type: 'string',
    hidden: ({document}) => !isPerson(document),
  }),
]
