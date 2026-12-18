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
