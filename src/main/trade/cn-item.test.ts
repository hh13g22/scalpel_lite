import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseItemText } from './clipboard'
import { translateCnItem } from './cn-item'

const fixture = (name: string): string => readFileSync(join(__dirname, '__fixtures__/cn', `${name}.txt`), 'utf8')
const CHINESE = /[\u4e00-\u9fff]/

/** Mod lines (the lines under a `{ ... }` header) that are still in Chinese. */
function untranslatedMods(english: string): string[] {
  const out: string[] = []
  let inMod = false
  for (const line of english.split('\n')) {
    if (line.startsWith('{')) inMod = true
    else if (line.startsWith('--------')) inMod = false
    else if (inMod && CHINESE.test(line)) out.push(line)
  }
  return out
}

describe('Chinese (Tencent client) items', () => {
  it('leaves English items alone', () => {
    const english = 'Item Class: Boots\nRarity: Rare\nGloom March\nCharmed Shoes\n--------\nItem Level: 71\n'
    expect(translateCnItem(english)).toBe(english)
  })

  it('reads a unique: name, base, class, level, corruption and rolls', () => {
    const item = parseItemText(fixture('unique-belt'))!
    expect(item).toMatchObject({
      itemClass: 'Belts',
      rarity: 'Unique',
      name: 'Headhunter',
      baseType: 'Heavy Belt',
      itemLevel: 80,
      corrupted: true,
    })
    expect(item.originalItemText).toContain('+64(40-60) to maximum Life')
    expect(item.originalItemText).toContain('+32(20-40) to Strength')
  })

  it('reads weapon damage, so the DPS line works', () => {
    const item = parseItemText(fixture('rare-crossbow'))!
    expect(item).toMatchObject({
      itemClass: 'Crossbows',
      rarity: 'Rare',
      physDamageMin: 40,
      physDamageMax: 80,
      attacksPerSecond: 1.6,
    })
    expect(item.originalItemText).toContain('85% increased Physical Damage')
  })

  it('reads a waystone: tier, rarity totals and mods', () => {
    const item = parseItemText(fixture('rare-waystone'))!
    expect(item).toMatchObject({ itemClass: 'Waystones', baseType: 'Waystone (Tier 14)', itemLevel: 82 })
    expect(item.originalItemText).toContain('Item Rarity: +52% (augmented)')
    expect(item.originalItemText).toContain('{ Prefix Modifier "痛苦" (Tier: 1) }')
    expect(item.originalItemText).toContain('40(40-50)% less effect of Curses on Monsters')
  })

  it('keeps fractured and desecrated mod headers and two-number rolls', () => {
    const english = translateCnItem(fixture('rare-quiver'))
    expect(english).toContain('{ Fractured Suffix Modifier "制箭之" }')
    expect(english).toContain('{ Desecrated Suffix Modifier "灭绝之" (Tier: 2) — Attack, Critical }')
    expect(english).toContain('Adds 25(25-29) to 43(37-45) Fire damage to Attacks')
  })

  it.each([
    'unique-belt',
    'unique-gloves',
    'unique-staff',
    'unique-bow',
    'rare-quiver',
    'rare-waystone',
    'rare-targe',
    'rare-crossbow',
  ])('translates every mod line of %s', (name) => {
    expect(untranslatedMods(translateCnItem(fixture(name)))).toEqual([])
  })
})
