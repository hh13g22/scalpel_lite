import { describe, expect, it } from 'vitest'
import modData from '../data/crafting/mod-data.json'
import rareGloves from './__fixtures__/rare-gloves.txt?raw'
import { parseItem } from './parser'
import { possibleMods, type ModData, type ModFamily } from './possible-mods'
import { chaosChances, familyChances, familyKey, formatChance, revealChances, tierShares } from './chances'

const fam = (type: string, kind: 'prefix' | 'suffix', weights: (number | undefined)[]): ModFamily => {
  const tiers = weights.map((weight, i) => ({ tier: i + 1, name: '', level: 1, text: '', weight }))
  return { type, kind, tiers, allTiers: tiers }
}

describe('chances', () => {
  it("divides each family's weight by the total", () => {
    const c = familyChances([fam('Life', 'prefix', [500, 500]), fam('Mana', 'suffix', [1000, 1000])])!
    expect(c.families.get('prefix:Life')!.chance).toBeCloseTo(1 / 3)
    expect(c.families.get('suffix:Mana')!.chance).toBeCloseTo(2 / 3)
    expect(c.incomplete).toBe(false)
  })

  it('leaves unknown weights out and says so', () => {
    const c = familyChances([fam('Life', 'prefix', [1000]), fam('Odd', 'prefix', [undefined])])!
    expect(c.families.get('prefix:Life')!.chance).toBe(1)
    expect(c.families.get('prefix:Odd')!.chance).toBeUndefined()
    expect(c.incomplete).toBe(true)
    expect(familyChances([fam('Odd', 'prefix', [undefined])])).toBeNull()
  })

  it('gives tier shares and readable percentages', () => {
    expect(tierShares(fam('Life', 'prefix', [250, 750])).get(2)).toBe(0.75)
    expect(formatChance(0.1234)).toBe('12 %')
    expect(formatChance(0.0456)).toBe('4.6 %')
    expect(formatChance(0.0004)).toBe('< 0.1 %')
  })

  it('uses the poe2db weights of real items, summing to 100 %', () => {
    const possible = possibleMods(parseItem(rareGloves)!, modData as unknown as ModData)!
    const families = [...possible.prefixes, ...possible.suffixes]
    const c = familyChances(families)!
    expect(c).not.toBeNull()
    const sum = families.reduce((s, f) => s + (c.families.get(familyKey(f))!.chance ?? 0), 0)
    expect(sum).toBeCloseTo(1)
  })
})

describe('item classes poe2db has no weights for', () => {
  it('estimates the chances from the same mods on other items', async () => {
    const { weightsEstimated } = await import('./possible-mods')
    const text = (await import('./__fixtures__/magic-sword.txt?raw')).default
    const data = modData as unknown as ModData
    const possible = possibleMods(parseItem(text)!, data)!
    expect(weightsEstimated(possible.baseName, data)).toBe(true)
    expect(familyChances([...possible.prefixes, ...possible.suffixes])).not.toBeNull()
  })
})

describe('chaos orb chances', () => {
  const slots = (prefix: number, suffix: number) => ({
    prefix: { used: prefix, max: 3 },
    suffix: { used: suffix, max: 3 },
  })
  const life = fam('Life', 'prefix', [1000])
  const mana = fam('Mana', 'prefix', [1000])
  const speed = fam('Speed', 'suffix', [1000])

  it('adds only on the side that has room after the removal', () => {
    // Prefixes full (3), suffixes 2/3: a removed prefix opens both sides, a removed suffix only suffixes.
    const pool = { prefix: [life], suffix: [speed] }
    const removals = [
      ...Array.from({ length: 3 }, () => ({ kind: 'prefix' as const, pool })),
      ...Array.from({ length: 2 }, () => ({ kind: 'suffix' as const, pool })),
    ]
    const c = chaosChances(slots(3, 2), removals, pool)!
    // Life: 3/5 x 1/2. Speed: 3/5 x 1/2 + 2/5 x 1.
    expect(c.families.get('prefix:Life')!.chance).toBeCloseTo(0.3)
    expect(c.families.get('suffix:Speed')!.chance).toBeCloseTo(0.7)
  })

  it("lets the removed mod's family roll again", () => {
    // Both sides full; the only removable mod is the Mana prefix, so Mana is back in the pool.
    const c = chaosChances(slots(3, 3), [{ kind: 'prefix', pool: { prefix: [life, mana], suffix: [] } }], {
      prefix: [life],
      suffix: [],
    })!
    expect(c.families.get('prefix:Life')!.chance).toBeCloseTo(0.5)
    expect(c.incomplete).toBe(false)
  })

  it('reports only the families asked for', () => {
    const pool = { prefix: [life], suffix: [speed] }
    const c = chaosChances(slots(3, 3), [{ kind: 'suffix', pool }], { prefix: [], suffix: [speed] })!
    expect(c.families.has('prefix:Life')).toBe(false)
    expect(c.families.get('suffix:Speed')!.chance).toBe(1)
  })

  it('says incomplete when a freed family has no known weight', () => {
    const odd = fam('Odd', 'prefix', [undefined])
    const c = chaosChances(slots(3, 3), [{ kind: 'prefix', pool: { prefix: [life, odd], suffix: [] } }], {
      prefix: [life],
      suffix: [],
    })!
    expect(c.families.get('prefix:Life')!.chance).toBe(1)
    expect(c.incomplete).toBe(true)
  })

  it('is null when nothing can be removed', () => {
    expect(chaosChances(slots(3, 3), [], { prefix: [life], suffix: [] })).toBeNull()
  })
})

describe('desecration reveals', () => {
  const abyssal = (type: string, groups = [type]): ModFamily => ({
    ...fam(type, 'suffix', [undefined]),
    abyssal: true,
    groups,
  })
  const regular = (type: string, weight: number, groups = [type]) => ({ ...fam(type, 'suffix', [weight]), groups })
  const of = (families: ModFamily[], echoes = false) => {
    const c = revealChances([{ chance: 1, families }], echoes, families)!
    return (type: string) => c.families.get(`suffix:${type}`)!
  }

  it('offers three different regular mods by weight when the side has no Abyssal-only one', () => {
    // Worked by hand: of A 1000, B 500, C 250, D 250 the set {A,B,C} comes 337/840 of the time,
    // {A,B,D} the same, {A,C,D} 13/84 and {B,C,D} 3/70.
    const chance = of([regular('A', 1000), regular('B', 500), regular('C', 250), regular('D', 250)])
    expect(chance('A').chance).toBeCloseTo(1 - 3 / 70)
    expect(chance('B').chance).toBeCloseTo(1 - 13 / 84)
    expect(chance('C').chance).toBeCloseTo(1 - 337 / 840)
  })

  it('offers 1.16 Abyssal-only mods on average, equally likely, the rest regular', () => {
    const lords = ['U', 'V', 'W', 'X', 'Y'].map((t) => abyssal(t))
    const plain = ['A', 'B', 'C', 'D'].map((t) => regular(t, 500))
    const chance = of([...lords, ...plain])
    expect(chance('U').chance).toBeCloseTo((0.85 + 2 * 0.14 + 3 * 0.01) / 5)
    expect(chance('U').estimated).toBe(true)
    expect(chance('A').chance).toBeCloseTo((2 * 0.85 + 0.14) / 4)
    expect(chance('A').estimated).toBeFalsy()
  })

  it('never offers two mods of the same group', () => {
    const chance = of([abyssal('U', ['Fire']), regular('A', 1, ['Fire']), regular('B', 1), regular('C', 1)])
    expect(chance('U').chance).toBeCloseTo(1)
    expect(chance('A').chance).toBe(0)
    expect(chance('B').chance).toBeCloseTo(1)
  })

  it('Omen of Abyssal Echoes gives a second look', () => {
    const lords = ['U', 'V', 'W', 'X', 'Y'].map((t) => abyssal(t))
    expect(of(lords, true)('U').chance).toBeCloseTo(1 - (1 - 0.232) ** 2)
  })
})
