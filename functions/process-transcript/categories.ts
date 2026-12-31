import type {KnownCategory} from './types'

/** How the AI refers to categories already in the studio. */
export const categoryRef = (index: number) => `c${index + 1}`

export const findCategory = <T extends KnownCategory>(categories: T[], ref: string | null) =>
  ref ? categories.find((_, index) => categoryRef(index) === ref) : undefined

/** The main category: the parent if there is one, otherwise the category itself. */
export function mainCategory<T extends KnownCategory>(categories: T[], category: T): T {
  return categories.find((other) => other._id === category.parent) ?? category
}

/** The list of categories given to the AI. */
export function describeCategories(categories: KnownCategory[]): string {
  return categories
    .map((category, index) => {
      const main = mainCategory(categories, category)
      return `${categoryRef(index)}: ${category.name}${main === category ? '' : ` (part of ${main.name})`}`
    })
    .join('\n')
}
