import { describe, expect, it } from 'vitest'
import rareCrossbow from './__fixtures__/rare-crossbow.txt?raw'
import rareGloves from './__fixtures__/rare-gloves.txt?raw'
import rareHelmet from './__fixtures__/rare-helmet.txt?raw'
import uniqueBelt from './__fixtures__/unique-belt.txt?raw'
import divineOrb from './__fixtures__/currency-divine.txt?raw'
import { buildCraft, type CraftResult, type CraftSelection, chanceLabel } from './craft-model'
import { AVAILABLE_CURRENCIES, type CurrencyId, type Grade } from './currency'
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

describe('buildCraft: reforging', () => {
  const RARITY = 0
  const LIFE = 2
  const CRIT = 5
  const reforge = (mark?: number, ...others: CurrencyId[]) =>
    ok(buildCraft(rareHelmet, { ...pick('reforge', ...others), grades: { reforge: 'greater' }, mark }))
  const types = (r: ReturnType<typeof ok>, side: 0 | 1) => r.sides[side].adds.map((f) => f.type)

  it('waits for a modifier to be marked', () => {
    const r = reforge()
    expect(r.needsMark).toBe(true)
    expect(r.noneApplies).toBe(false)
    expect(r.sides.map((s) => s.showAdds)).toEqual([false, false])
    expect(r.sides.flatMap((s) => s.mods).every((x) => x.markable && !x.marked && !x.removedBy)).toBe(true)
  })

  it.each([
    ['prefixes', RARITY, 0],
    ['prefixes', LIFE, 0],
    ['suffixes', CRIT, 1],
  ] as const)('lists only %s, summing to 100 %%, for the modifier at %i', (key, mark, side) => {
    const r = reforge(mark)
    expect(r.needsMark).toBe(false)
    expect(r.sides[1 - side].adds).toEqual([])
    expect(chanceSum(r, [key])).toBeCloseTo(1, 10)
    expect(r.sides[side].title).toBe('Can become')
    expect(r.sides.flatMap((s) => s.mods).flatMap((x) => (x.marked && x.removedBy ? [x.index] : []))).toEqual([mark])
  })

  it('lets the marked family back in and keeps the families of the other modifiers out', () => {
    expect(types(reforge(LIFE), 0)).toContain('IncreasedLife')
    expect(types(reforge(LIFE), 0)).not.toContain('ItemFoundRarityIncreasePrefix')
    expect(types(reforge(RARITY), 0)).toContain('ItemFoundRarityIncreasePrefix')
    expect(types(reforge(RARITY), 0)).not.toContain('IncreasedLife')
    expect(types(reforge(CRIT), 1)).not.toContain('FireResistance')
  })

  it('compares with a Chaos Orb: each column has its own odds', () => {
    const r = reforge(LIFE, 'chaos')
    const by = Object.fromEntries(r.chancesBy!.map((c) => [c.id, c.chances]))
    const label = (id: string, type: string) => {
      const f = r.sides.flatMap((s) => s.adds).find((x) => x.type === type)!
      return chanceLabel(f, by[id])
    }
    expect(label('reforge', 'IncreasedLife')).toBe(
      chanceLabel({ kind: 'prefix', type: 'IncreasedLife' }, reforge(LIFE).chances),
    )
    // The Chaos Orb can bring Life back too, but only when Life is what it removes.
    expect(label('chaos', 'IncreasedLife')).toMatch(/%/)
    // Suffixes: the marked prefix can't become one.
    expect(label('reforge', 'ChaosResistance')).toBe('–')
  })

  it('stays usable on high level items, where the basic material is not', () => {
    const r = ok(buildCraft(rareHelmet, pick('reforge')))
    expect(r.currencyErrors.reforge).toBeUndefined()
    expect(r.picked[0].grade).toBe('greater')
  })
})

describe('desecration on full sides', () => {
  const SINISTRAL = 'Omen of Sinistral Necromancy'
  const DEXTRAL = 'Omen of Dextral Necromancy'
  /** The gloves have 3 prefixes and 3 suffixes; this drops their last suffix. */
  const openSuffix = rareGloves.slice(0, rareGloves.indexOf('{ Suffix Modifier "of the Parched"'))
  const desecrate = (text: string, omens: string[] = []) => {
    const r = buildCraft(text, { currencies: ['desecrate'], grades: {}, omens })
    if (!r.ok) throw new Error(r.reason)
    const struck = r.sides.map((s) => s.mods.filter((m) => m.removedBy).length)
    return { r, out: r.picked[0].outcome, struck }
  }

  it('an omen aimed at the full side replaces one of its modifiers, even with room on the other side', () => {
    const { r, out, struck } = desecrate(openSuffix, [SINISTRAL])
    expect(r.sides.map((s) => s.slot.used)).toEqual([3, 2])
    expect(out.error).toBeUndefined()
    expect(out.suffixes).toBeNull()
    expect(struck).toEqual([3, 0])
    expect(out.removeChance).toBeCloseTo(1 / 3)
    expect(out.removal).toMatch(/prefixes are full/)
  })

  it('without an omen it uses the open side and removes nothing', () => {
    const { out, struck } = desecrate(openSuffix)
    expect(out.prefixes).toBeNull()
    expect(out.suffixes!.length).toBeGreaterThan(0)
    expect(struck).toEqual([0, 0])
    expect(out.destructive).toBe(false)
  })

  it('a full item can lose any modifier, or only one of the omen side', () => {
    expect(desecrate(rareGloves).struck).toEqual([3, 3])
    expect(desecrate(rareGloves).out.removeChance).toBeCloseTo(1 / 6)
    expect(desecrate(rareGloves, [DEXTRAL]).struck).toEqual([0, 3])
    expect(desecrate(rareGloves, [DEXTRAL]).out.removeChance).toBeCloseTo(1 / 3)
  })

  it("lists the removed modifier's own family: it can come back", () => {
    const texts = desecrate(rareGloves).out.suffixes!.map((f) => f.tiers[0].text)
    expect(texts.some((t) => /Fire Resistance/.test(t))).toBe(true)
    expect(texts.some((t) => /Rarity of Items/.test(t))).toBe(true)
  })

  it('Omen of Putrefaction replaces every modifier, even with a side omen or a free slot', () => {
    expect(desecrate(openSuffix, ['Omen of Putrefaction']).struck).toEqual([3, 2])
    expect(desecrate(openSuffix, ['Omen of Putrefaction']).out.prefixes!.length).toBeGreaterThan(0)
    expect(desecrate(openSuffix, ['Omen of Putrefaction', SINISTRAL]).struck).toEqual([3, 2])
  })

  it('never replaces Fractured modifiers', () => {
    const fractured = rareGloves.replace(/\{ Prefix Modifier/g, '{ Fractured Prefix Modifier')
    expect(desecrate(fractured).struck).toEqual([0, 3])
    expect(desecrate(fractured, [SINISTRAL]).out.error).toMatch(/Fractured/)
  })
})

describe('desecration chances', () => {
  const openSuffix = rareGloves.slice(0, rareGloves.indexOf('{ Suffix Modifier "of the Parched"'))
  const desecrate = (text: string, grade: Grade = 'preserved', omens: string[] = []) => {
    const r = ok(buildCraft(text, { currencies: ['desecrate'], grades: { desecrate: grade }, omens }))
    const all = r.sides.flatMap((s) => s.adds)
    const sum = (keep: (f: (typeof all)[number]) => boolean) =>
      all.filter(keep).reduce((n, f) => n + (r.chances?.families.get(`${f.kind}:${f.type}`)?.chance ?? 0), 0)
    return { r, all, sum }
  }

  it('three options are offered, 1.16 of them Abyssal-only', () => {
    const { r, all, sum } = desecrate(openSuffix)
    expect(sum(() => true)).toBeCloseTo(3)
    expect(sum((f) => !!f.abyssal)).toBeCloseTo(1.16)
    expect(chanceLabel(all.find((f) => f.abyssal)!, r.chances)).toMatch(/^≈ [\d.]+ %$/)
    expect(chanceLabel(all.find((f) => !f.abyssal)!, r.chances)).toMatch(/^[\d.]+ %$/)
  })

  it('an Ancient bone shifts the regular mods, not the Abyssal-only ones', () => {
    const chance = (grade: Grade, type: string) => desecrate(openSuffix, grade).r.chances?.families.get(type)?.chance
    const { all } = desecrate(openSuffix)
    const key = (f?: (typeof all)[number]) => `${f!.kind}:${f!.type}`
    const lord = key(all.find((f) => f.abyssal))
    expect(chance('ancient', lord)).toBeCloseTo(chance('preserved', lord)!)
    const regular = all.filter((f) => !f.abyssal).map(key)
    expect(regular.some((k) => Math.abs((chance('ancient', k) ?? 0) - chance('preserved', k)!) > 0.01)).toBe(true)
    expect(desecrate(openSuffix, 'ancient').sum(() => true)).toBeCloseTo(3)
  })

  it('on a full item each side counts for the modifiers it can lose', () => {
    const { all, sum } = desecrate(rareGloves)
    expect(sum(() => true)).toBeCloseTo(3)
    // Gloves only have Abyssal-only suffixes: half the removals make room there.
    expect(all.some((f) => f.abyssal && f.kind === 'prefix')).toBe(false)
    expect(sum((f) => !!f.abyssal)).toBeCloseTo(1.16 / 2)
  })

  it('has its own column next to another currency', () => {
    const r = ok(buildCraft(openSuffix, { currencies: ['exalted', 'desecrate'], grades: {}, omens: [] }))
    const bones = r.chancesBy!.find((c) => c.id === 'desecrate')!.chances
    const lord = r.sides.flatMap((s) => s.adds).find((f) => f.abyssal)!
    expect(chanceLabel(lord, bones)).toMatch(/^≈/)
    expect(chanceLabel(lord, r.chancesBy!.find((c) => c.id === 'exalted')!.chances)).toBe('–')
  })
})

describe('expedition alloys and fluxes', () => {
  /** Without their last suffix (3 prefixes, 2 suffixes). */
  const openSuffix = rareGloves.slice(0, rareGloves.indexOf('{ Suffix Modifier "of the Parched"'))
  const use = (text: string, id: CurrencyId, omens: string[] = []) => {
    const r = ok(buildCraft(text, { currencies: [id], grades: {}, omens }))
    return {
      r,
      out: r.picked[0].outcome,
      option: (name: string) => r.picked[0].outcome.options?.find((o) => o.name === name),
    }
  }

  it("lists the alloys that work on the item's class, with what each gives", () => {
    const { out, option } = use(rareGloves, 'alloy')
    expect(out.error).toBeUndefined()
    expect(out.options!.map((o) => o.name)).toEqual([
      'Adaptive Alloy',
      'Expansive Alloy',
      'Swift Alloy',
      'Cyclonic Alloy',
      'Prismatic Alloy',
      'Mystic Alloy',
      'Sovereign Alloy',
    ])
    expect(option('Prismatic Alloy')!.text).toBe('Damage Penetrates (9-15)% Elemental Resistances')
    // Ring, belt and weapon alloys stay out.
    expect(option('Runic Alloy')).toBeUndefined()
    expect(use(rareCrossbow, 'alloy').option("The Runebinder's Alloy")!.text).toBe('+2 to Ballista Totem Limit')
  })

  it('removes from the side the new modifier needs when that side is full, from anywhere otherwise', () => {
    const full = use(rareGloves, 'alloy')
    expect(full.option('Prismatic Alloy')!.detail).toBe('Prefix · removes 1 of 3 prefix modifiers (33.3% each)')
    expect(full.option('Mystic Alloy')!.detail).toBe('Suffix · removes 1 of 3 suffix modifiers (33.3% each)')
    const open = use(openSuffix, 'alloy')
    expect(open.option('Prismatic Alloy')!.detail).toMatch(/1 of 3 prefix/)
    expect(open.option('Mystic Alloy')!.detail).toBe('Suffix · removes 1 of 5 modifiers (20% each)')
    // Different odds per alloy: no single chance on the modifiers.
    expect(open.out.removeChance).toBeUndefined()
  })

  it('Crystallisation omens pick the side, and say when that leaves no room', () => {
    const dextral = use(rareGloves, 'alloy', ['Omen of Dextral Crystallisation'])
    expect(dextral.r.sides.map((s) => s.mods.filter((m) => m.removedBy).length)).toEqual([0, 3])
    expect(dextral.option('Mystic Alloy')!.warning).toBeUndefined()
    expect(dextral.option('Prismatic Alloy')!.warning).toMatch(/prefixes are full/)
  })

  it('needs a Rare item', () => {
    expect(use(rareGloves.replace('Rarity: Rare', 'Rarity: Magic'), 'alloy').out.error).toMatch(/Rare/)
  })

  it('fluxes turn a resistance into the same tier of another, or the matching Chaos tier', () => {
    // The gloves have one: +24(21-25)% to Fire Resistance, tier 5.
    const { out, option } = use(rareGloves, 'flux')
    expect(out.options!.map((o) => o.name)).toEqual(['Chilling Flux', 'Crackling Flux', 'Void Flux'])
    expect(option('Chilling Flux')!.text).toBe('+(21-25)% to Cold Resistance')
    expect(option('Void Flux')!.text).toBe('+(16-19)% to Chaos Resistance')
    expect(option('Void Flux')!.detail).toBe('Replaces your Fire Resistance')
    expect(option('Void Flux')!.warning).toBeUndefined()
  })

  it('fluxes need a resistance to change', () => {
    expect(use(rareCrossbow, 'flux').out.error).toMatch(/No Fire, Cold or Lightning/)
  })

  it('fluxes share the odds between resistances and flag one the item already has', () => {
    const two = rareGloves.replace(
      /\{ Suffix Modifier "of the Parched"[^\n]*\n[^\n]*/,
      '{ Suffix Modifier "of the Yeti" (Tier: 4) — Elemental, Cold, Resistance }\n+28(26-30)% to Cold Resistance',
    )
    const { out } = use(two, 'flux')
    expect(out.options!.filter((o) => o.name === 'Void Flux').map((o) => o.detail)).toEqual([
      'Replaces your Fire Resistance (50%)',
      'Replaces your Cold Resistance (50%)',
    ])
    expect(out.options!.find((o) => o.name === 'Blazing Flux')!.warning).toMatch(/already have Fire/)
  })
})
