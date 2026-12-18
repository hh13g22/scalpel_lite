// Roll quality and Divine Orb odds, from the value ranges the advanced copy shows:
// "Adds 9(5-9) to 9(9-15) Fire Damage" is a 9 rolled in 5-9 and a 9 rolled in 9-15.
// A Divine Orb rerolls each value uniformly within its range; tiers don't change.
// Higher is taken as better for every value.
// ponytail: a few stats are better low (e.g. reduced requirements); flag them if one shows up.

import type { ParsedItem, ParsedMod } from './parser'

export interface ValueRoll {
  value: number
  min: number
  max: number
  /** Smallest step between two rolls (1, or 0.01 for "5.49(5-5.9)"). */
  step: number
}

export interface ModRoll {
  /** 0 = worst roll of the tier, 1 = best (the average over the mod's values). */
  quality: number
  /** Chance a Divine Orb leaves the mod better than now. */
  better: number
  perfect: boolean
}

const NUMBER = String.raw`-?\d+(?:\.\d+)?`
const RANGED = new RegExp(`(${NUMBER})\\((${NUMBER})-(${NUMBER})\\)`, 'g')
const EPS = 1e-9

const decimals = (s: string) => s.split('.')[1]?.length ?? 0

/** Every "value(min-max)" of a stat line. */
export function lineRolls(line: string): ValueRoll[] {
  return [...line.matchAll(RANGED)].map(([, v, lo, hi]) => ({
    value: Number(v),
    min: Number(lo),
    max: Number(hi),
    step: 10 ** -Math.max(decimals(v), decimals(lo), decimals(hi)),
  }))
}

/** The possible rolls of a value, as fractions of its range (0 … 1). */
function outcomes(r: ValueRoll): number[] {
  const n = Math.round((r.max - r.min) / r.step)
  return Array.from({ length: n + 1 }, (_, i) => i / n)
}

const position = (r: ValueRoll) => Math.min(1, Math.max(0, (r.value - r.min) / (r.max - r.min)))
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

// ponytail: exact count up to this many combinations, sampling above it.
const EXACT_LIMIT = 200_000
const SAMPLES = 20_000

/** Deterministic random numbers, so the same item always shows the same odds. */
function seeded(seed = 0x9e3779b9): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Chance that the average of fresh rolls beats `now`: exact when small enough, sampled otherwise. */
function chanceAbove(spaces: number[][], now: number): number {
  const total = spaces.reduce((n, s) => n * s.length, 1)
  if (total <= EXACT_LIMIT) {
    let wins = 0
    const walk = (i: number, sum: number): void => {
      if (i === spaces.length) {
        if (sum / spaces.length > now + EPS) wins++
        return
      }
      for (const x of spaces[i]) walk(i + 1, sum + x)
    }
    walk(0, 0)
    return wins / total
  }
  const rand = seeded()
  let wins = 0
  for (let k = 0; k < SAMPLES; k++) {
    const sum = spaces.reduce((acc, s) => acc + s[Math.floor(rand() * s.length)], 0)
    if (sum / spaces.length > now + EPS) wins++
  }
  return wins / SAMPLES
}

/** Quality and Divine odds of a mod, or undefined when none of its values has a range. */
export function modRoll(lines: string[]): ModRoll | undefined {
  const rolls = lines.flatMap(lineRolls).filter((r) => r.max > r.min)
  if (rolls.length === 0) return undefined
  const quality = mean(rolls.map(position))
  return {
    quality,
    better: chanceAbove(rolls.map(outcomes), quality),
    perfect: quality >= 1 - EPS,
  }
}

export interface ItemRolls {
  mods: { mod: ParsedMod; index: number; roll: ModRoll }[]
  /** Average quality of the mods a Divine rerolls. */
  average: number
  /** Chance a Divine raises that average. */
  better: number
  /** Fractured mods: a Divine leaves their values alone. */
  locked: number
}

const REROLLED: ParsedMod['kind'][] = ['implicit', 'prefix', 'suffix', 'unique']

/** What a Divine Orb rerolls on the item (only implicits with the Omen of the Blessed). */
export function itemRolls(item: ParsedItem, { implicitsOnly = false } = {}): ItemRolls {
  const fractured = (m: ParsedMod) => !!m.qualifier?.includes('Fractured')
  const candidates = item.mods
    .map((mod, index) => ({ mod, index }))
    .filter(({ mod }) => (implicitsOnly ? mod.kind === 'implicit' : REROLLED.includes(mod.kind)))
  const mods = candidates
    .filter(({ mod }) => !fractured(mod))
    .flatMap(({ mod, index }) => {
      const roll = modRoll(mod.lines)
      return roll ? [{ mod, index, roll }] : []
    })
  const average = mods.length ? mean(mods.map((m) => m.roll.quality)) : 0
  // Each mod's quality is the mean of its values, so sample per mod then average.
  let better = 0
  if (mods.length) {
    const spaces = mods.map(({ mod }) =>
      lineRolls(mod.lines.join('\n'))
        .filter((r) => r.max > r.min)
        .map(outcomes),
    )
    const rand = seeded()
    let wins = 0
    for (let k = 0; k < SAMPLES; k++) {
      const q = mean(spaces.map((vs) => mean(vs.map((s) => s[Math.floor(rand() * s.length)]))))
      if (q > average + EPS) wins++
    }
    better = wins / SAMPLES
  }
  return { mods, average, better, locked: candidates.filter(({ mod }) => fractured(mod)).length }
}
