// Ported from LazyPoe2 (GPL-3.0, github.com/andyanthoine/LazyPoe2).
// Changed in Scalpel: Chaos Orb odds rebuild the pool for each mod it may remove (the removed
// family and its mod-group mates can roll again), which matches LazyPoe2's own screenshots.
// Chance of each modifier family when a currency adds one modifier: its tiers' spawn weights
// over the weights of everything that can roll (prefixes and suffixes together).

import type { ModFamily } from './possible-mods'

export interface FamilyChance {
  /** 0 to 1; undefined when the family's weight is unknown. */
  chance?: number
  /** Some of its tiers have no known weight: the chance leaves them out. */
  partial?: boolean
  /** Its real weight isn't known: counted as likely as the others of its kind. */
  estimated?: boolean
}

export interface Chances {
  /** By "kind:type". */
  families: Map<string, FamilyChance>
  /** Some families have unknown weights: the other chances are a bit too high. */
  incomplete: boolean
}

export const familyKey = (f: Pick<ModFamily, 'kind' | 'type'>) => `${f.kind}:${f.type}`

/** null when no weight is known at all. */
export function familyChances(families: ModFamily[]): Chances | null {
  const weightOf = (f: ModFamily) => f.tiers.reduce((sum, t) => sum + (t.weight ?? 0), 0)
  const total = families.reduce((sum, f) => sum + weightOf(f), 0)
  if (total <= 0) return null
  const result: Chances = { families: new Map(), incomplete: false }
  for (const f of families) {
    const known = f.tiers.filter((t) => t.weight !== undefined)
    if (!known.length) {
      result.incomplete = true
      result.families.set(familyKey(f), {})
      continue
    }
    const partial = known.length < f.tiers.length
    if (partial) result.incomplete = true
    result.families.set(familyKey(f), { chance: weightOf(f) / total, partial })
  }
  return result
}

/** Affix counts of a Rare item, for the Chaos Orb. */
export type ChaosSlots = Record<'prefix' | 'suffix', { used: number; max: number }>

/** One way the Chaos Orb's removal can go: one modifier it may remove (each equally likely). */
export interface ChaosRemoval {
  kind: 'prefix' | 'suffix'
  /** What can roll on each side once that modifier is gone: its family, and any family that
   *  shared a mod group with it, can roll again. */
  pool: Record<'prefix' | 'suffix', ModFamily[]>
}

/**
 * Chaos Orb: it removes one of `removals` at random, then adds one modifier on a side that has
 * room after that, from what can roll then. A family's chance is the average, over the removals,
 * of its weight / the weights of the sides with room. Only the families of `report` are returned.
 */
export function chaosChances(
  slots: ChaosSlots,
  removals: ChaosRemoval[],
  report: Record<'prefix' | 'suffix', ModFamily[]>,
): Chances | null {
  if (removals.length === 0) return null
  const weightOf = (f: ModFamily) => f.tiers.reduce((sum, t) => sum + (t.weight ?? 0), 0)
  const chance = new Map<string, number>()
  let incomplete = false
  for (const removal of removals) {
    const open = (['prefix', 'suffix'] as const).filter(
      (k) => slots[k].used - (k === removal.kind ? 1 : 0) < slots[k].max,
    )
    const families = open.flatMap((k) => removal.pool[k])
    // An unknown weight leaves the total too low: the chances shown are then a little high.
    if (families.some((f) => f.tiers.some((t) => t.weight === undefined))) incomplete = true
    const total = families.reduce((sum, f) => sum + weightOf(f), 0)
    if (total <= 0) continue
    for (const f of families) {
      const key = familyKey(f)
      chance.set(key, (chance.get(key) ?? 0) + weightOf(f) / total / removals.length)
    }
  }
  if (chance.size === 0) return null
  const result: Chances = { families: new Map(), incomplete }
  for (const f of [...report.prefix, ...report.suffix]) {
    const known = f.tiers.filter((t) => t.weight !== undefined)
    if (!known.length) {
      result.incomplete = true
      result.families.set(familyKey(f), {})
      continue
    }
    const partial = known.length < f.tiers.length
    if (partial) result.incomplete = true
    result.families.set(familyKey(f), { chance: chance.get(familyKey(f)) ?? 0, partial })
  }
  return result
}

/** One way a desecration can go: how likely it is, and what the Well of Souls can then offer. */
export interface Reveal {
  chance: number
  families: ModFamily[]
}

/**
 * How often 1, 2 or 3 of the 3 options are Abyssal-only mods: a community count of 563 rings
 * (Preserved Collarbone, item level 65+), from exiledesk.com/en/blog/desecration-weights.
 * ponytail: used for every item, rings are all anyone has counted.
 */
const ABYSSAL_OPTIONS = [0.85, 0.14, 0.01]
const OPTIONS = 3

/**
 * Desecration: the chance that each family is among the 3 options offered (they add up to 300 %).
 * The Abyssal-only options come first, all as likely (poe2db and Craft of Exile only have a
 * placeholder weight for them); regular mods fill the rest by spawn weight. No two options share
 * a mod group. `echoes`: Omen of Abyssal Echoes, one reroll when the mod isn't offered at first.
 */
export function revealChances(reveals: Reveal[], echoes: boolean, report: ModFamily[]): Chances | null {
  const weightOf = (f: ModFamily) => (f.abyssal ? f.tiers.length : f.tiers.reduce((sum, t) => sum + (t.weight ?? 0), 0))
  const chance = new Map<string, number>()
  for (const reveal of reveals) {
    const drawable = reveal.families
      .map((f) => ({ key: familyKey(f), abyssal: f.abyssal, groups: f.groups ?? [f.type], weight: weightOf(f) }))
      .filter((f) => f.weight > 0)
    const abyssal = drawable.filter((f) => f.abyssal)
    const regular = drawable.filter((f) => !f.abyssal)
    const offered = new Map<string, number>()
    const draw = (left: number, abyssalLeft: number, taken: string[], odds: number): void => {
      if (left === 0) return
      const pool = (abyssalLeft > 0 ? abyssal : regular).filter((f) => !f.groups.some((g) => taken.includes(g)))
      if (pool.length === 0) {
        if (abyssalLeft > 0) draw(left, 0, taken, odds)
        return
      }
      const total = pool.reduce((sum, f) => sum + f.weight, 0)
      for (const f of pool) {
        const p = (odds * f.weight) / total
        offered.set(f.key, (offered.get(f.key) ?? 0) + p)
        draw(left - 1, abyssalLeft - 1, [...taken, ...f.groups], p)
      }
    }
    if (abyssal.length) ABYSSAL_OPTIONS.forEach((odds, i) => draw(OPTIONS, i + 1, [], odds))
    else draw(OPTIONS, 0, [], 1)
    for (const [key, p] of offered)
      chance.set(key, (chance.get(key) ?? 0) + reveal.chance * (echoes ? 1 - (1 - p) ** 2 : p))
  }
  if (chance.size === 0) return null
  const result: Chances = { families: new Map(), incomplete: false }
  for (const f of report) {
    const known = f.abyssal ? f.tiers : f.tiers.filter((t) => t.weight !== undefined)
    const partial = known.length < f.tiers.length
    if (partial) result.incomplete = true
    result.families.set(
      familyKey(f),
      known.length ? { chance: chance.get(familyKey(f)) ?? 0, partial, estimated: f.abyssal } : {},
    )
  }
  return result
}

/** Both results in one (keys don't overlap: they're on different sides). */
export function mergeChances(a: Chances | null, b: Chances | null): Chances | null {
  if (!a || !b) return a ?? b
  return { families: new Map([...a.families, ...b.families]), incomplete: a.incomplete || b.incomplete }
}

/** Share of each tier within its family (tier number -> 0 to 1), for the tooltip. */
export function tierShares(family: ModFamily): Map<number, number> {
  const total = family.tiers.reduce((sum, t) => sum + (t.weight ?? 0), 0)
  return new Map(
    family.tiers.filter((t) => t.weight !== undefined && total > 0).map((t) => [t.tier, t.weight! / total]),
  )
}

export function formatChance(chance: number): string {
  const percent = chance * 100
  if (percent >= 9.95) return `${Math.round(percent)} %`
  if (percent >= 0.1) return `${percent.toFixed(1)} %`
  return '< 0.1 %'
}
