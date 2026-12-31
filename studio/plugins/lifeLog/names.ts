import {defineField, type SanityDocument} from 'sanity'

type Named = {firstName?: string; lastName?: string; name?: string}

/** People have a first and last name. Groups, such as bands and studios, have one name. */
export const displayName = ({firstName, lastName, name}: Named) =>
  name || [firstName, lastName].filter(Boolean).join(' ') || 'Unnamed'

/** Puts first and last name side by side. */
export const nameFieldset = {
  name: 'name',
  title: 'Name',
  description: 'Someone known by a single name has only a first name.',
  options: {columns: 2},
}

/** First and last name, shared by the types that can be a person. */
export const personNameFields = (isPerson: (document?: SanityDocument) => boolean = () => true) => [
  defineField({
    name: 'firstName',
    fieldset: 'name',
    type: 'string',
    hidden: ({document}) => !isPerson(document),
    validation: (rule) =>
      rule.custom((value, {document}) => !isPerson(document) || !!value || 'Required'),
  }),
  defineField({
    name: 'lastName',
    fieldset: 'name',
    type: 'string',
    hidden: ({document}) => !isPerson(document),
  }),
]
