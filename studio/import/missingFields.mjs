const isEmpty = (value) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)

/** The old fields that a document has nothing for. */
export function missingFields(document, fields) {
  const missing = Object.fromEntries(
    Object.entries(fields).filter(([field]) => isEmpty(document[field])),
  )
  // A month and day from another year's release would make up a date.
  if (!isEmpty(document.year) && document.year !== fields.year) {
    delete missing.month
    delete missing.day
  }
  // A day only makes sense in its own month.
  if (!isEmpty(document.month) && document.month !== fields.month) delete missing.day
  return missing
}
