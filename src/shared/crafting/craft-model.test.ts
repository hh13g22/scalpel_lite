import { describe, expect, it } from 'vitest'
import rareCrossbow from './__fixtures__/rare-crossbow.txt?raw'
import rareGloves from './__fixtures__/rare-gloves.txt?raw'
import uniqueBelt from './__fixtures__/unique-belt.txt?raw'
import divineOrb from './__fixtures__/currency-divine.txt?raw'
import { buildCraft, type CraftResult, type CraftSelection, chanceLabel } from './craft-model'
import { AVAILABLE_CURRENCIES, type CurrencyId } from './currency'
import { familyKey } from './chances'

const pick = (...currencies: CurrencyId[]): CraftSelection => ({ currencies, grades: {}, omens: [] })

function ok(result: CraftResult) {
  if (!result.ok) throw new Error(`expected a craft result, got ${result.reason}`)
  return result
}

/** Sum of the chances of the families listed on the given sides. */
function chanceSum(result: ReturnType<typeof ok>, sides: ('prefixes' | 'suffixes')[]): number {
  let sum = 0
  for (const side of result.sides.filter((s) => sides.includes(s.key)))
    for (const f of side.adds) sum += result.chances?.families.get(familyKey(f))?.chance ?? 0
  return sum
}

/** Drops the first modifier block whose header starts with `header` (and its stat lines). */
function withoutFirst(text: string, header: string): string {
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex((l) => l.startsWith(header))
  let end = start + 1
  while (end < lines.length && !lines[end].startsWith('{') && lines[end] !== '--------') end++
  return [...lines.slice(0, start), ...lines.slice(end)].join('\n')
}

describe('buildCraft', () => {
  it('lists what Exalted can add on both sides, chances summing to 100 %', () => {
    const result = ok(buildCraft(rareCrossbow, pick('exalted')))
    const [prefixes, suffixes] = result.sides
    expect(prefixes.slot).toEqual({ used: 2, max: 3 })
    expect(prefixes.adds.length).toBeGreaterThan(0)
    expect(suffixes.adds.length).toBeGreaterThan(0)
    expect(chanceSum(result, ['prefixes', 'suffixes'])).toBeCloseTo(1, 2)
  })

  it("matches LazyPoe2's own Exalted Orb chances on this crossbow", () => {
    const result = ok(buildCraft(rareCrossbow, pick('exalted')))
    const label = (text: string) => {
      const family = result.sides.flatMap((s) => s.adds).find((f) => f.tiers[0].text.startsWith(text))
      if (!family) throw new Error(`no family ${text}`)
      return chanceLabel(family, result.chances)
    }
    expect(label('Adds (34-51) to (58-86) Physical Damage')).toBe('9.2 %')
    expect(label('Loads an additional bolt')).toBe('0.4 %')
    expect(label('(57-66)% increased Critical Hit Chance')).toBe('?')
  })

  it("matches LazyPoe2's own Chaos Orb chances on these gloves (the removed family can come back)", () => {
    const result = ok(buildCraft(rareGloves, pick('chaos')))
    const label = (text: string) => {
      const family = result.sides[0].adds.find((f) => f.tiers[0].text.startsWith(text))
      if (!family) throw new Error(`no family ${text}`)
      return chanceLabel(family, result.chances)
    }
    // docs/overlay-chaos.png in LazyPoe2.
    expect(label('+(105-124) to maximum Mana')).toBe('9.4 %')
    expect(label('+(140-159) to maximum Life')).toBe('9.4 %')
    expect(label('+(347-450) to Accuracy Rating')).toBe('6.3 %')
    expect(label('Adds (1-3) to (48-59) Lightning damage to Attacks')).toBe('3.9 %')
    expect(label('Adds (10-15) to (18-26) Physical Damage to Attacks')).toBe('7.7 %')
    expect(label('Adds (16-20) to (25-31) Cold damage to Attacks')).toBe('3.9 %')
    expect(label('Adds (20-24) to (33-36) Fire damage to Attacks')).toBe('3.9 %')
  })

  it('keeps Chaos on the side the Erasure omen names', () => {
    const result = ok(
      buildCraft(rareGloves, { currencies: ['chaos'], grades: {}, omens: ['Omen of Sinistral Erasure'] }),
    )
    const sum = (i: 0 | 1) =>
      result.sides[i].adds.reduce((s, f) => s + (result.chances?.families.get(familyKey(f))?.chance ?? 0), 0)
    // A prefix is removed, so only prefixes have room afterwards. The listed prefixes don't
    // reach 100 %: the rest is the removed prefix's own family rolling back.
    expect(sum(1)).toBe(0)
    expect(sum(0)).toBeGreaterThan(0.8)
    expect(sum(0)).toBeLessThan(1)
  })

  it('keeps chances to the open side when the other is full', () => {
    const text = withoutFirst(rareGloves, '{ Suffix Modifier')
    const result = ok(buildCraft(text, pick('exalted')))
    const [prefixes, suffixes] = result.sides
    expect(prefixes.slot.used).toBe(prefixes.slot.max)
    expect(prefixes.adds).toEqual([])
    expect(suffixes.adds.length).toBeGreaterThan(0)
    expect(chanceSum(result, ['suffixes'])).toBeCloseTo(1, 2)
  })

  it('works out each currency alone when several are ticked', () => {
    const result = ok(buildCraft(rareCrossbow, pick('exalted', 'chaos')))
    expect(result.chances).toBeNull()
    expect(result.chancesBy?.map((c) => c.id)).toEqual(['exalted', 'chaos'])
    expect(result.chancesBy?.every((c) => c.chances !== null)).toBe(true)
  })

  it('flags Chaos Orb as destructive', () => {
    const result = ok(buildCraft(rareCrossbow, pick('chaos')))
    expect(result.sides[0].destructive).toBe(true)
    expect(result.sides[1].destructive).toBe(true)
  })

  it('refuses copies without affix headers', () => {
    const simple = rareCrossbow
      .split(/\r?\n/)
      .filter((l) => !l.startsWith('{'))
      .join('\n')
    expect(buildCraft(simple, pick('exalted'))).toEqual({ ok: false, reason: 'simple-copy' })
  })

  it('says unknown-base for a base the data lacks', () => {
    const text = rareCrossbow.replace('Desolate Crossbow', 'Imaginary Crossbow')
    expect(buildCraft(text, pick('exalted'))).toEqual({ ok: false, reason: 'unknown-base' })
  })

  it('says not-craftable for currency', () => {
    expect(buildCraft(divineOrb, pick('exalted'))).toEqual({ ok: false, reason: 'not-craftable' })
  })

  it('says not-an-item for text that is not an item copy', () => {
    expect(buildCraft('hello', pick('exalted'))).toEqual({ ok: false, reason: 'not-an-item' })
  })

  it('reports why currencies cannot be used on a unique', () => {
    const result = ok(buildCraft(uniqueBelt, pick('exalted', 'chaos', 'regal')))
    const adding = AVAILABLE_CURRENCIES.filter((c) => ['exalted', 'chaos', 'regal'].includes(c.id))
    for (const c of adding) expect(result.currencyErrors[c.id]).toBeTruthy()
    expect(result.noneApplies).toBe(true)
    expect(result.sides.every((s) => !s.showAdds)).toBe(true)
  })
})
