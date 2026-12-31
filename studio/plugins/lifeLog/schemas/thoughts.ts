import {BlockquoteIcon} from '@sanity/icons/Blockquote'
import {defineArrayMember, defineType} from 'sanity'
import {QuoteDecorator} from '../QuoteDecorator'

/** A short summary with exact words from the memo inline, marked with the `quote` decorator. */
export const thoughts = defineType({
  name: 'thoughts',
  title: 'Thoughts',
  type: 'array',
  of: [
    defineArrayMember({
      type: 'block',
      styles: [{title: 'Normal', value: 'normal'}],
      lists: [],
      marks: {
        annotations: [],
        decorators: [
          {
            title: 'My exact words',
            value: 'quote',
            icon: BlockquoteIcon,
            component: QuoteDecorator,
          },
          {title: 'Emphasis', value: 'em'},
        ],
      },
    }),
  ],
})
