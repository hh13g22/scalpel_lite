import { describe, expect, it } from 'vitest'
import rareCrossbow from './__fixtures__/rare-crossbow.txt?raw'
import { parseItem } from './parser'
import { itemRolls, lineRolls, modRoll } from './rolls'

describe('lineRolls', () => {
  it('reads each value with its tier range', () => {
    expect(lineRolls('Adds 9(5-9) to 9(9-15) Fire Damage')).toEqual([
      { value: 9, min: 5, max: 9, step: 1 },
      { value: 9, min: 9, max: 15, step: 1 },
    ])
  })

  it('keeps decimals and negative ranges', () => {
    expect(lineRolls('Leeches 5.49(5-5.9)% of Physical Damage as Mana')).toEqual([
      { value: 5.49, min: 5, max: 5.9, step: 0.01 },
    ])
    expect(lineRolls('-12(-15--10)% to Chaos Resistance')).toEqual([{ value: -12, min: -15, max: -10, step: 1 }])
  })

  it('finds nothing on a line without ranges', () => {
    expect(lineRolls('+1 Charm Slot')).toEqual([])
  })
})

describe('modRoll', () => {
  it('scores a single value and counts the rolls above it', () => {
    // 16 in 15-25: 1/10 of the way, 9 of the 11 possible rolls are higher.
    const r = modRoll(['16(15-25)% increased Cooldown Recovery Rate'])!
    expect(r.quality).toBeCloseTo(0.1)
    expect(r.better).toBeCloseTo(9 / 11)
    expect(r.perfect).toBe(false)
  })

  it('averages a mod with several values, and a perfect roll cannot improve', () => {
    const r = modRoll(['Adds 9(5-9) to 15(9-15) Fire Damage'])!
    expect(r.quality).toBe(1)
    expect(r.better).toBe(0)
    expect(r.perfect).toBe(true)
  })

  it('works out the odds for two values exactly', () => {
    // a in 0-1, b in 0-1 (four equally likely pairs); now (1, 0) → average 0.5.
    // Only (1, 1) beats it.
    const r = modRoll(['Adds 1(0-1) to 0(0-1) Damage'])!
    expect(r.quality).toBe(0.5)
    expect(r.better).toBeCloseTo(1 / 4)
  })

  it('is undefined for a mod without a range', () => {
    expect(modRoll(['+1 Charm Slot'])).toBeUndefined()
  })
})

describe('itemRolls', () => {
  it('lists every rollable mod of the crossbow with the average', () => {
    const r = itemRolls(parseItem(rareCrossbow)!)
    expect(r.mods.map((m) => m.mod.kind)).toEqual(['implicit', 'prefix', 'prefix', 'suffix', 'suffix'])
    // Mana per kill 35 in 28-35 is a perfect roll.
    expect(r.mods[4].roll.perfect).toBe(true)
    expect(r.average).toBeGreaterThan(0)
    expect(r.average).toBeLessThan(1)
    expect(r.better).toBeGreaterThan(0)
    expect(r.better).toBeLessThan(1)
  })

  it('leaves fractured mods out: a Divine does not change them', () => {
    const text = rareCrossbow.replace('{ Prefix Modifier "Smouldering"', '{ Fractured Prefix Modifier "Smouldering"')
    const r = itemRolls(parseItem(text)!)
    expect(r.mods.map((m) => m.mod.name)).not.toContain('Smouldering')
    expect(r.locked).toBe(1)
  })

  it('only rolls implicits with the Omen of the Blessed', () => {
    const r = itemRolls(parseItem(rareCrossbow)!, { implicitsOnly: true })
    expect(r.mods.map((m) => m.mod.kind)).toEqual(['implicit'])
  })
})
