type Named = {firstName?: string; lastName?: string; name?: string}

/** People have a first and last name. Groups, such as bands and studios, have one name. */
export const displayName = ({firstName, lastName, name}: Named) =>
  name || [firstName, lastName].filter(Boolean).join(' ') || 'Unnamed'
