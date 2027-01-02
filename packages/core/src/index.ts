export interface General {
  name: string
  /** Ordered content language tags. The first is the default. */
  languages: string[]
}

export function parseGeneral(value: unknown): General {
  if (
    !value ||
    typeof value !== 'object' ||
    !('name' in value) ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    value.name.trim().length > 100
  ) {
    throw new Error('Enter a project name of up to 100 characters.')
  }
  if (
    !('languages' in value) ||
    !Array.isArray(value.languages) ||
    !value.languages.length ||
    !value.languages.every((tag) => typeof tag === 'string')
  ) {
    throw new Error('Select at least one content language.')
  }

  const languages = Intl.getCanonicalLocales(value.languages)
  if (languages.length !== value.languages.length) {
    throw new Error('Each language can only be added once.')
  }
  // Explicitly select public fields. Never forward arbitrary file metadata.
  return { name: value.name.trim(), languages }
}
