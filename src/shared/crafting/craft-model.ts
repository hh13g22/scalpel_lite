// Ported from LazyPoe2 (GPL-3.0, github.com/andyanthoine/LazyPoe2).
// The crafting logic of LazyPoe2's ItemView.vue, without its Vue state: given an item copy and
// the picked currencies, grades and omens, what each side can get and the chance of each mod.
// Prices, gear score, gear compare and the debug recorder are left out.

import {
  type Chances,
  chaosChances,
  familyChances,
  familyKey,
  formatChance,
  mergeChances,
  revealChances,
} from './chances'
import {
  AVAILABLE_CURRENCIES,
  applyCurrency,
  type CombinedFamily,
  type CurrencyContext,
  type CurrencyDef,
  type CurrencyId,
  type CurrencyOutcome,
  combineOutcomes,
  currencyById,
  defaultGrade,
  filterByLevel,
  type Grade,
  type GradeDef,
  gradesFor,
} from './currency'
import alloyData from '../data/crafting/alloys.json'
import { modData } from './mod-data'
import {
  type AffixSlots,
  affixSlots,
  canBeRare,
  isSimpleCopy,
  type ParsedItem,
  type ParsedMod,
  parseItem,
} from './parser'
import {
  type AffixKind,
  type AlloyDef,
  bloodforgedMods,
  itemGroups,
  resistanceSwaps,
  corruptionFamilies,
  currentModTiers,
  desecratedMods,
  type ModFamily,
  type ModTier,
  possibleMods,
  weightsEstimated,
} from './possible-mods'

export interface CraftSelection {
  currencies: CurrencyId[]
  grades: Partial<Record<CurrencyId, Grade>>
  omens: string[]
  /** Reforging: index (in item.mods) of the modifier to mark. */
  mark?: number
}

export interface PickedCurrency {
  currency: CurrencyDef
  grade: Grade
  outcome: CurrencyOutcome
}

export interface CurrentMod {
  mod: ParsedMod
  /** Index in item.mods. */
  index: number
  /** Every tier of its family on this base, best first (undefined: not found). */
  tiers?: ModTier[]
  fractured: boolean
  /** Picked currencies that may remove it, with their chance when random. */
  removedBy?: { id: CurrencyId; chance?: number }[]
  /** Reforging is picked and can mark it. */
  markable: boolean
  /** It is the modifier marked for reforging. */
  marked: boolean
  /** A picked Fracturing Orb's chance to fracture it. */
  fractureChance?: number
}

export interface CraftSide {
  key: 'prefixes' | 'suffixes'
  kind: AffixKind
  slot: AffixSlots['prefixes']
  mods: CurrentMod[]
  /** What can be added: from the picked currencies, or everything that can roll when none is. */
  adds: CombinedFamily[]
  /** Whether `adds` is listed at all. */
  showAdds: boolean
  /** The list's title (what the list means when no currency is picked). */
  title: string
  /** The listed mods come at the cost of existing ones: title in red. */
  destructive: boolean
}

export type CraftFailure = 'not-an-item' | 'not-craftable' | 'simple-copy' | 'unknown-base'

export type CraftResult =
  | { ok: false; reason: CraftFailure }
  | {
      ok: true
      item: ParsedItem
      baseName: string
      itemClass?: string
      sides: [CraftSide, CraftSide]
      picked: PickedCurrency[]
      /** Why each currency can't be used on this item (none: usable). */
      currencyErrors: Partial<Record<CurrencyId, string>>
      /** Reforging is picked but no modifier is marked yet. */
      needsMark: boolean
      /** Currencies are ticked but none can be used on this item. */
      noneApplies: boolean
      /** One adding currency (or none): the chance of each listed family. */
      chances: Chances | null
      /** Several adding currencies: each one's chances over what it alone can add. */
      chancesBy: { id: CurrencyId; chances: Chances | null }[] | null
      /** No currency picked, a Rare with one side full: free side as an Exalted, full side as a Chaos. */
      splitChances: boolean
      /** poe2db has no weights for this item class: estimated from other items. */
      weightsEstimated: boolean
      /** Vaal Orb enchantments, when ticked and usable. */
      enchants: ModFamily[]
      /** A unique's implicit and unique mods (shown in place of the empty sides). */
      uniqueMods: ParsedMod[]
      dataVersion: string
    }

const SIDE = { prefixes: 'prefix', suffixes: 'suffix' } as const
const CRAFTABLE_RARITIES = ['Normal', 'Magic', 'Rare', 'Unique']

/** The grade picked for a currency, if it exists for this item (Reforging materials depend on it). */
function gradeOf(
  id: CurrencyId,
  picked: Grade | undefined,
  itemClass: string | undefined,
  itemLevel: number | undefined,
): Grade {
  const currency = currencyById(id)
  const grades = gradesFor(currency, itemClass) ?? []
  if (picked && grades.some((g) => g.id === picked)) return picked
  const usual = defaultGrade(currency)
  // The usual grade may be capped below this item's level (basic Forgemarks): take one that isn't.
  const fits = (g?: GradeDef) => !g?.maxItemLevel || (itemLevel ?? 0) <= g.maxItemLevel
  return fits(grades.find((g) => g.id === usual)) ? usual : (grades.find(fits)?.id ?? usual)
}

export function buildCraft(text: string, sel: CraftSelection): CraftResult {
  const item = parseItem(text)
  if (!item) return { ok: false, reason: 'not-an-item' }
  // Currency, gems, fragments…: no prefixes or suffixes to craft.
  if (!CRAFTABLE_RARITIES.includes(item.rarity)) return { ok: false, reason: 'not-craftable' }
  if (isSimpleCopy(item)) return { ok: false, reason: 'simple-copy' }
  const data = modData
  const possible = possibleMods(item, data)
  if (!possible) return { ok: false, reason: 'unknown-base' }

  const slots = affixSlots(item)
  const itemClass = data.bases[possible.baseName]?.itemClass
  const modTiers = currentModTiers(item, data)
  // The marked modifier is gone before its replacement rolls: work the pools out without it.
  const unmarked =
    sel.mark !== undefined && item.mods[sel.mark]
      ? { ...item, mods: item.mods.filter((_, i) => i !== sel.mark) }
      : undefined
  const afterMark = unmarked && possibleMods(unmarked, data)
  const baseContext: CurrencyContext = {
    corruptions: corruptionFamilies(possible.baseName, data),
    desecrated: desecratedMods(item, data),
    desecratedWithout: (gone) => desecratedMods({ ...item, mods: item.mods.filter((_, i) => !gone.includes(i)) }, data),
    mark:
      unmarked && afterMark
        ? { index: sel.mark!, possible: afterMark, bloodforged: bloodforgedMods(unmarked, data) }
        : undefined,
    essences: data.essences,
    alloys: alloyData as AlloyDef[],
    groups: itemGroups(item, data),
    swaps: resistanceSwaps(item, data),
    itemClass,
    fresh: item.rarity === 'Magic' ? (possibleMods({ ...item, mods: [] }, data) ?? undefined) : undefined,
    modLevels: modTiers.map((tiers, i) => tiers?.find((t) => t.name === item.mods[i].name)?.level),
  }

  const picked: PickedCurrency[] = AVAILABLE_CURRENCIES.filter((c) => sel.currencies.includes(c.id)).map((c) => {
    const grade = gradeOf(c.id, sel.grades[c.id], itemClass, item.itemLevel)
    return {
      currency: c,
      grade,
      outcome: applyCurrency(item, possible, c.id, grade, { ...baseContext, omens: sel.omens }),
    }
  })
  const combined = picked.length
    ? combineOutcomes(picked.map((p) => ({ id: p.currency.id, outcome: p.outcome })))
    : null
  const currencyErrors: Partial<Record<CurrencyId, string>> = {}
  for (const c of AVAILABLE_CURRENCIES) {
    const error = applyCurrency(
      item,
      possible,
      c.id,
      gradeOf(c.id, undefined, itemClass, item.itemLevel),
      baseContext,
    ).error
    if (error) currencyErrors[c.id] = error
  }
  const noneApplies = picked.length > 0 && !picked.some((p) => !p.outcome.error)
  const adding = picked.filter((p) => !p.outcome.error && (p.outcome.prefixes || p.outcome.suffixes))

  // Kept when the marked modifier can't become anything: another one still can.
  const markable = picked.find((p) => p.outcome.markable)?.outcome.markable ?? []

  // Modifiers the picked currencies may remove or fracture.
  const removable = new Map<number, { id: CurrencyId; chance?: number }[]>()
  const fracturable = new Map<number, number>()
  for (const p of picked) {
    if (p.outcome.error) continue
    for (const i of p.outcome.removable ?? [])
      removable.set(i, [...(removable.get(i) ?? []), { id: p.currency.id, chance: p.outcome.removeChance }])
    if (p.outcome.fractureChance !== undefined)
      for (const i of p.outcome.fracturable ?? []) fracturable.set(i, p.outcome.fractureChance)
  }

  const sideOf = (key: 'prefixes' | 'suffixes'): Omit<CraftSide, 'showAdds' | 'title' | 'destructive'> => ({
    key,
    kind: SIDE[key],
    slot: slots[key],
    mods: item.mods
      .map((mod, index) => ({
        mod,
        index,
        tiers: modTiers[index],
        fractured: !!mod.qualifier?.includes('Fractured'),
        removedBy: removable.get(index),
        markable: markable.includes(index),
        marked: markable.includes(index) && index === sel.mark,
        fractureChance: fracturable.get(index),
      }))
      .filter(({ mod }) => mod.kind === SIDE[key]),
    adds: ((combined ? combined[key] : possible[key]) ?? []) as CombinedFamily[],
  })

  const showAdds = (side: ReturnType<typeof sideOf>): boolean => {
    if (!side.adds.length || noneApplies) return false
    if (combined) return true
    // A full side can still change: a Regal Orb turns a Magic item Rare, a Chaos Orb replaces a mod.
    return !item.corrupted && !item.sanctified && !item.mirrored && item.rarity !== 'Unique'
  }
  const titleOf = (side: ReturnType<typeof sideOf>): string => {
    if (combined) return adding.length === 1 && adding[0].currency.id === 'reforge' ? 'Can become' : 'Can add'
    if (side.slot.used < side.slot.max) return 'Can roll'
    if (item.rarity === 'Normal') return 'Can roll after an upgrade (Transmutation or Alchemy Orb)'
    if (!canBeRare(item)) return 'Can roll after removing a mod (Orb of Annulment)'
    if (item.rarity === 'Magic') return 'Can roll after an upgrade (Regal Orb)'
    return 'Can roll by replacing a mod (Chaos Orb)'
  }
  const destructiveOf = (side: ReturnType<typeof sideOf>): boolean => {
    if (combined) return picked.some((p) => !p.outcome.error && p.outcome[side.key] !== null && p.outcome.destructive)
    if (side.slot.used < side.slot.max || item.rarity === 'Normal') return false
    return !canBeRare(item) || item.rarity === 'Rare'
  }
  const sides = (['prefixes', 'suffixes'] as const).map((key) => {
    const side = sideOf(key)
    return { ...side, showAdds: showAdds(side), title: titleOf(side), destructive: destructiveOf(side) }
  }) as [CraftSide, CraftSide]
  const listed = sides.filter((s) => s.showAdds)

  /**
   * The Chaos Orb's chances: each modifier it may remove is equally likely, and once it's gone
   * the pool is worked out again (its family, and families sharing a mod group with it, can roll).
   * `report`: the families to give a chance for.
   */
  const chaosFor = (removable: number[], minLevel: number, report: Record<'prefix' | 'suffix', ModFamily[]>) =>
    chaosChances(
      { prefix: slots.prefixes, suffix: slots.suffixes },
      removable.flatMap((i) => {
        const kind = item.mods[i].kind
        if (kind !== 'prefix' && kind !== 'suffix') return []
        const after = possibleMods({ ...item, mods: item.mods.filter((_, k) => k !== i) }, data)
        if (!after) return []
        return [
          {
            kind,
            pool: { prefix: filterByLevel(after.prefixes, minLevel), suffix: filterByLevel(after.suffixes, minLevel) },
          },
        ]
      }),
      report,
    )
  const chaosOf = (outcome: CurrencyOutcome) =>
    chaosFor(outcome.removable ?? [], outcome.minLevel, {
      prefix: outcome.prefixes ?? [],
      suffix: outcome.suffixes ?? [],
    })

  const revealsOf = (o: CurrencyOutcome) =>
    revealChances(o.reveals ?? [], sel.omens.includes('Omen of Abyssal Echoes'), [
      ...(o.prefixes ?? []),
      ...(o.suffixes ?? []),
    ])

  const splitChances =
    !adding.length &&
    item.rarity === 'Rare' &&
    listed.some((s) => s.slot.used >= s.slot.max) &&
    listed.some((s) => s.slot.used < s.slot.max)

  let chances: Chances | null = null
  if (adding.length <= 1) {
    const one = adding[0]
    if (one?.currency.id === 'chaos') chances = chaosOf(one.outcome)
    else if (one?.currency.id === 'desecrate') chances = revealsOf(one.outcome)
    else if (!one && item.rarity === 'Rare') {
      const free = listed.filter((s) => s.slot.used < s.slot.max).flatMap((s) => s.adds)
      const full = listed.filter((s) => s.slot.used >= s.slot.max).map((s) => s.kind)
      chances = mergeChances(
        free.length ? familyChances(free) : null,
        full.length
          ? chaosFor(
              item.mods.flatMap((m, i) =>
                (m.kind === 'prefix' || m.kind === 'suffix') && !m.qualifier?.includes('Fractured') ? [i] : [],
              ),
              0,
              {
                prefix: full.includes('prefix') ? possible.prefixes : [],
                suffix: full.includes('suffix') ? possible.suffixes : [],
              },
            )
          : null,
      )
    } else chances = familyChances(listed.flatMap((s) => s.adds))
  }

  const chancesBy =
    adding.length < 2
      ? null
      : adding.map(({ currency: { id }, outcome }) => {
          if (id === 'desecrate') return { id, chances: revealsOf(outcome) }
          if (id === 'chaos') {
            // Every listed family: the other currency may list one a Chaos Orb can bring back too.
            const adds = (kind: AffixKind) => listed.filter((s) => s.kind === kind).flatMap((s) => s.adds)
            const chances = chaosFor(outcome.removable ?? [], outcome.minLevel, {
              prefix: adds('prefix'),
              suffix: adds('suffix'),
            })
            for (const [key, f] of chances?.families ?? []) if (f.chance === 0) chances?.families.delete(key)
            return { id, chances }
          }
          const own = listed
            .flatMap((s) => s.adds)
            .filter((f) => f.tiersBy?.[id]?.length)
            .map((f) => ({ ...f, tiers: f.tiersBy[id] as ModTier[] }))
          return { id, chances: familyChances(own) }
        })

  return {
    ok: true,
    item,
    baseName: possible.baseName,
    itemClass,
    sides,
    picked,
    currencyErrors,
    needsMark: markable.length > 0 && !markable.includes(sel.mark ?? -1),
    noneApplies,
    chances,
    chancesBy,
    splitChances,
    weightsEstimated: weightsEstimated(possible.baseName, data),
    enchants: picked.find((p) => p.outcome.enchants && !p.outcome.error)?.outcome.enchants ?? [],
    uniqueMods: item.rarity === 'Unique' ? item.mods.filter((m) => m.kind === 'implicit' || m.kind === 'unique') : [],
    dataVersion: modData.version,
  }
}

/** "12 %", "≥ 3.4 %" (some tiers have no known weight), "≈ 3.4 %" (estimated), "?" (no known weight), or "–" (can't add it). */
export function chanceLabel(family: Pick<ModFamily, 'kind' | 'type'>, chances: Chances | null | undefined): string {
  const c = chances?.families.get(familyKey(family))
  if (chances && !c) return '–'
  return c?.chance === undefined ? '?' : (c.partial ? '≥ ' : c.estimated ? '≈ ' : '') + formatChance(c.chance)
}

/** "T3" or "T1–T5", best tier first. */
export function tierSpan(tiers: ModTier[]): string {
  const best = tiers[0]?.tier
  const worst = tiers[tiers.length - 1]?.tier
  return best === worst ? `T${best}` : `T${best}–T${worst}`
}
