import { waystoneRegex, type WaystoneRegex } from './vendor/waystones/Waystone.Gen'
import type { RegexLanguage } from './regex-language'
import { WAYSTONE_MODS_TR } from './tr/waystone-mods-tr'

/** PoE2 waystone affix type. Used for display grouping in the picker (Prefixes /
 *  Suffixes sections) -- either affix can be placed in the Want or Avoid column.
 *  The Maps generator's "danger" axis doesn't apply here -- waystones don't carry
 *  a per-mod ranking. */
export type WaystoneAffix = 'PREFIX' | 'SUFFIX'

export interface WaystoneMod {
  /** Stable id from the poe2.re token -- used for selection sets and presets. */
  id: number
  regex: string
  /** Display text in poe2.re's placeholder form (e.g. "Monsters deal #% of Damage as
   *  Extra Fire"). The vendor source joins the rare multi-line mod with `|`; the
   *  renderer splits on it. */
  text: string
  affix: WaystoneAffix
  /** Roll ranges per `#` placeholder in the mod text. Empty when the mod has no
   *  numeric component (e.g. "Players are periodically Cursed with Enfeeble"). */
  ranges: number[][]
  /** Discrete sample values seen in vendor data. Used by the regex engine to choose
   *  a default magnitude when the user selects the mod without a specific value. */
  values: number[]
  /** poe2.re affix tags (e.g. "map_key_high", "default"). Carried through for future
   *  grouping; not used by the engine. */
  tags: string[]
  /** Localized search keywords (used in TR mode so untranslated mods stay searchable). */
  searchText?: string
  /** Whether `text`/`regex` comes from an official localized client string. */
  translated?: boolean
}

/** Format the raw vendor text for display: the generated source uses `##%`/`##`
 *  placeholders for ranges; our ModList renderer expects single `#`. Collapse them and
 *  leave the `|` separator intact for the rare multi-line mod. */
function formatText(rawName: string): string {
  return rawName.replace(/##%/g, '#%').replace(/##/g, '#')
}

function tokensToMods(data: WaystoneRegex[]): WaystoneMod[] {
  return data.map((m) => ({
    id: m.id,
    regex: m.regex,
    text: formatText(m.name),
    affix: m.prefix ? 'PREFIX' : 'SUFFIX',
    ranges: m.ranges,
    values: m.values,
    tags: m.tags,
  }))
}

/** 1.0 waystone mods that poe.re's data (checked at 1.0.0.5.3) doesn't have yet. Hand-kept here, not
 *  in the generated file, so `npm run sync-regex` can't drop them; delete an entry once poe.re
 *  lists that mod. Ids are made up and must never change: saved presets store them. They have no
 *  Turkish text yet, so Turkish mode shows them in English. */
export const MISSING_FROM_POE_RE: WaystoneMod[] = [
  {
    id: -1001,
    regex: 'l proj',
    text: 'Monsters fire # additional Projectiles',
    affix: 'SUFFIX',
    ranges: [[2, 3]],
    values: [2, 3],
    tags: ['default'],
    searchText: 'monsters fire additional projectiles',
  },
  {
    id: -1002,
    regex: 'l modi',
    text: 'Rare Monsters have # additional Modifier',
    affix: 'SUFFIX',
    ranges: [[1, 1]],
    values: [1],
    tags: ['default'],
    searchText: 'rare monsters additional modifier',
  },
]

/** poe.re fragments that also match a mod in MISSING_FROM_POE_RE, narrowed: "fir" (Extra Fire) is
 *  found in "Monsters fire # additional Projectiles". Drop an entry when poe.re fixes it. */
const NARROWED: Record<number, string> = { [-1591080103]: 'a fir' }

export const WAYSTONE_MODS: WaystoneMod[] = [
  ...tokensToMods(waystoneRegex).map((m) => (NARROWED[m.id] ? { ...m, regex: NARROWED[m.id] } : m)),
  ...MISSING_FROM_POE_RE,
]

export function getWaystoneMods(lang: RegexLanguage = 'en'): WaystoneMod[] {
  if (lang === 'en') return WAYSTONE_MODS
  return WAYSTONE_MODS.map((m) => {
    const tr = WAYSTONE_MODS_TR[m.id]
    if (!tr) return m
    return {
      ...m,
      text: tr.text,
      regex: tr.regex,
      searchText: tr.searchText,
      translated: tr.translated,
    }
  })
}
