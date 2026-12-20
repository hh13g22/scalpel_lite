import { describe, expect, it } from 'vitest'
import { WAYSTONE_MODS } from '@shared/data/regex/waystone-mods'
import rareT15 from '@shared/crafting/__fixtures__/rare-waystone.txt?raw'
import rareT1 from '@shared/crafting/__fixtures__/rare-waystone-t1.txt?raw'
import { DEFAULT_THRESHOLDS, WAYSTONE_DANGER, gradeSearches } from './map-grades'

/** The stash search's rules: space-separated terms all must match, a quoted term may hold
 *  `a|b` alternatives, a leading `!` negates the term, matching ignores case and `$` ends a line. */
function stashSearchMatches(search: string, item: string): boolean {
  const terms = [...search.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2])
  return terms.every((t) => {
    const neg = t.startsWith('!')
    const hit = new RegExp(neg ? t.slice(1) : t, 'im').test(item)
    return neg ? !hit : hit
  })
}

const waystone = (rarity: number, ...mods: string[]): string =>
  `Item Class: Waystones\nRarity: Rare\nGrim Haven\nWaystone (Tier 15)\n--------\nWaystone Tier: 15\nItem Rarity: +${rarity}% (augmented)\n--------\n${mods.join('\n')}\n`

const FREE = '35% less effect of Curses on Monsters'
const ANNOYING = '26% more Monster Life'
const DANGEROUS = 'Monsters deal 22(20-24)% of Damage as Extra Fire'
const DEADLY =
  'Monsters have 102(80-120)% increased Critical Hit Chance\nMonsters have +13(11-15)% Critical Damage Bonus'

describe('map grades', () => {
  it('rates every waystone mod the app knows', () => {
    for (const m of WAYSTONE_MODS) expect(WAYSTONE_DANGER[m.id], m.text).toBeDefined()
  })

  it('keeps every search inside the 250 character stash search limit', () => {
    for (const [grade, search] of Object.entries(gradeSearches(DEFAULT_THRESHOLDS)))
      expect(search.length, grade).toBeLessThanOrEqual(250)
  })

  const s = gradeSearches(DEFAULT_THRESHOLDS)
  const grades = (item: string) =>
    Object.entries(s)
      .filter(([, q]) => stashSearchMatches(q, item))
      .map(([g]) => g)

  it('puts rich, clean maps in S, A and B', () => {
    expect(grades(waystone(50, FREE))).toEqual(['S', 'A', 'B'])
  })
  it('drops a map one grade per worse mod', () => {
    expect(grades(waystone(50, ANNOYING))).toEqual(['A', 'B'])
    expect(grades(waystone(50, DANGEROUS))).toEqual(['B'])
  })
  it('trashes deadly or poor maps', () => {
    expect(grades(waystone(50, DEADLY))).toEqual(['trash'])
    expect(grades(waystone(24, FREE))).toEqual(['trash'])
    expect(grades(waystone(9, FREE))).toEqual(['trash'])
  })
  it('uses the rarity thresholds', () => {
    expect(grades(waystone(40, FREE))).toEqual(['A', 'B'])
    expect(grades(waystone(25, FREE))).toEqual(['B'])
    expect(grades(waystone(134, FREE))).toEqual(['S', 'A', 'B'])
  })
  it('trashes the desecrated no-damage mod', () => {
    expect(grades(waystone(50, 'Players and their Minions deal no damage for 3 out of every 10 seconds'))).toEqual([
      'trash',
    ])
  })
  it('grades real copied waystones', () => {
    // T15 +34% with Elemental Weakness; T1 +14% with monster crit: both trash.
    expect(grades(rareT15)).toEqual(['trash'])
    expect(grades(rareT1)).toEqual(['trash'])
  })
})
