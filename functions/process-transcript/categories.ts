import type {KnownCategory} from './types'

/** How the AI refers to categories already in the studio. */
export const categoryRef = (index: number) => `c${index + 1}`

export const findCategory = <T extends KnownCategory>(categories: T[], ref: string | null) =>
  ref ? categories.find((_, index) => categoryRef(index) === ref) : undefined

/** The list of categories given to the AI. */
export const describeCategories = (categories: KnownCategory[]): string =>
  categories.map((category, index) => `${categoryRef(index)}: ${category.name}`).join('\n')
