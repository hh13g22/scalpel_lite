import type { CraftSelection } from '@shared/crafting/craft-model'
import { usePersistedJSON } from '../regex/mapmods-helpers'

export type StoredSelection = Pick<CraftSelection, 'currencies' | 'grades'>

const DEFAULT: StoredSelection = { currencies: ['exalted'], grades: {} }

/** Keeps a hand-edited or old value from crashing the panel. Unknown ids are harmless:
 *  buildCraft only looks up the currencies it knows. */
function validate(raw: unknown): StoredSelection {
  const v = raw as Partial<StoredSelection> | null
  return {
    currencies: Array.isArray(v?.currencies) ? v.currencies.filter((c) => typeof c === 'string') : DEFAULT.currencies,
    grades: v?.grades && typeof v.grades === 'object' ? v.grades : {},
  }
}

/** The picked currencies and grades, kept across items and restarts (omens are not: they
 *  are used up, so each item starts without). */
export function useCraftSelection() {
  return usePersistedJSON<StoredSelection>('craft:selection', DEFAULT, validate)
}
