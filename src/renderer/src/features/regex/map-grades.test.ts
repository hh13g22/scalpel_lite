import { describe, expect, it } from 'vitest'
import { MISSING_FROM_POE_RE, WAYSTONE_MODS } from '@shared/data/regex/waystone-mods'
import rareT15 from '@shared/crafting/__fixtures__/rare-waystone.txt?raw'
import rareT1 from '@shared/crafting/__fixtures__/rare-waystone-t1.txt?raw'
import cnWaystone from './__fixtures__/cn/rare-waystone.txt?raw'
import cnData from '@shared/data/cn/cn-data.json'
import { makeCnText } from '@shared/cn/cn-text'
import { DEFAULT_THRESHOLDS, WAYSTONE_DANGER, WAYSTONE_ZH, gradeSearches } from './map-grades'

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

/** A waystone with the given reward lines (a missing number leaves the line out) and mods. */
const waystone = (
  rarity: number | null,
  mods: string[],
  other: { monsterRarity?: number; pack?: number } = {},
): string =>
  [
    'Item Class: Waystones\nRarity: Rare\nGrim Haven\nWaystone (Tier 15)\n--------\nWaystone Tier: 15',
    rarity !== null && `Item Rarity: +${rarity}% (augmented)`,
    other.pack !== undefined && `Pack Size: +${other.pack}% (augmented)`,
    other.monsterRarity !== undefined && `Monster Rarity: +${other.monsterRarity}% (augmented)`,
    `--------\n${mods.join('\n')}\n`,
  ]
    .filter(Boolean)
    .join('\n')

const FREE = '35% less effect of Curses on Monsters'
const ANNOYING = '26% more Monster Life'
const DANGEROUS = 'Monsters deal 22(20-24)% of Damage as Extra Fire'
const DEADLY =
  'Monsters have 102(80-120)% increased Critical Hit Chance\nMonsters have +13(11-15)% Critical Damage Bonus'

describe('map grades', () => {
  it('finds the 1.0 mods poe.re lacks, and only them', () => {
    const sample = (text: string) => text.replace(/#/g, '15').replace(/\|/g, '\n')
    for (const added of MISSING_FROM_POE_RE) {
      expect(new RegExp(added.regex, 'i').test(sample(added.text)), added.text).toBe(true)
      for (const other of WAYSTONE_MODS) {
        if (other === added) continue
        expect(new RegExp(added.regex, 'i').test(sample(other.text)), `${added.regex} in ${other.text}`).toBe(false)
        expect(new RegExp(other.regex, 'i').test(sample(added.text)), `${other.regex} in ${added.text}`).toBe(false)
      }
    }
  })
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

  it('grades by Item Rarity, whatever the mods', () => {
    for (const mods of [[FREE], [ANNOYING, DANGEROUS], [DEADLY], [DEADLY, DANGEROUS]]) {
      expect(grades(waystone(134, mods))).toEqual(['S', 'A', 'B'])
      expect(grades(waystone(40, mods))).toEqual(['S', 'A', 'B'])
      expect(grades(waystone(39, mods))).toEqual(['A', 'B'])
      expect(grades(waystone(25, mods))).toEqual(['A', 'B'])
      expect(grades(waystone(24, mods))).toEqual(['B'])
      expect(grades(waystone(15, mods))).toEqual(['B'])
    }
  })
  it('lets Monster Rarity and Pack Size earn a B, not more', () => {
    expect(grades(waystone(null, [DANGEROUS], { monsterRarity: 45 }))).toEqual(['B'])
    expect(grades(waystone(5, [ANNOYING], { pack: 30 }))).toEqual(['B'])
    expect(grades(waystone(null, [ANNOYING], { pack: 13 }))).toEqual(['B'])
  })
  it('leaves low-reward clean maps as C: in no search', () => {
    expect(grades(waystone(5, [FREE]))).toEqual([])
    expect(grades(waystone(null, []))).toEqual([])
  })
  it('trashes a map below B with a deadly mod', () => {
    expect(grades(waystone(14, [DEADLY]))).toEqual(['trash'])
    expect(grades(waystone(null, [DEADLY], { pack: 9 }))).toEqual(['trash'])
    expect(grades(waystone(9, ['Players and their Minions deal no damage for 3 out of every 10 seconds']))).toEqual([
      'trash',
    ])
  })
  it('never calls a map both Trash and B, for any mod and rarity', () => {
    for (const mod of WAYSTONE_MODS)
      for (const rarity of [0, 9, 14, 15, 30, 60]) {
        const g = grades(waystone(rarity, [mod.text.replace(/#/g, '15').replace(/\|/g, '\n')]))
        expect(g.includes('B'), `${rarity}% ${mod.text}`).toBe(rarity >= 15)
        if (g.includes('trash')) expect(g).toEqual(['trash'])
      }
  })
  it('takes any waystone when every reward line is off', () => {
    const none = { rarity: 0, monsterRarity: 0, packSize: 0 }
    const q = gradeSearches({ ...DEFAULT_THRESHOLDS, b: none }).B
    expect(stashSearchMatches(q, waystone(null, []))).toBe(true)
  })
  it('grades real copied waystones', () => {
    // T15 +34% with Elemental Weakness: A. T1 +14% with monster crit: B for its Pack Size.
    expect(grades(rareT15)).toEqual(['A', 'B'])
    expect(grades(rareT1)).toEqual(['B'])
  })
  // The user's own maps, with the grade they expect.
  it.each([
    [
      'Death Expedition',
      'S',
      'Revives Available: 0\nItem Rarity: +51%\nPack Size: +9%\nMonster Effectiveness: +13%\nWaystone Drop Chance: +105%',
      'Area has patches of Chilled Ground\nMonsters have 11% increased Attack, Cast and Movement Speed\nMonster have 110% increased Elemental Ailment Application\nMonsters have 98% increased Stun Buildup\nMonster Damage Penetrates 12% Elemental Resistances\nPlayers have 27% less Cooldown Recovery Rate',
    ],
    [
      'Dark Progression',
      'A',
      'Revives Available: 2\nItem Rarity: +31%\nPack Size: +9%\nMonster Effectiveness: +16%\nWaystone Drop Chance: +80%',
      'Monsters deal 16% of Damage as Extra Fire\nMonsters have 13% increased Attack, Cast and Movement Speed\nMonster Damage Penetrates 13% Elemental Resistances\nPlayers have 36% less Recovery Rate of Life and Energy Shield',
    ],
    [
      'Morbid Compass',
      'S',
      'Revives Available: 2\nItem Rarity: +43%\nMonster Effectiveness: +16%\nWaystone Drop Chance: +65%',
      'Players are periodically Cursed with Enfeeble\nMonsters deal 17% of Damage as Extra Cold\n+30% Monster Elemental Resistances\nPlayers have 40% less Recovery Rate of Life and Energy Shield',
    ],
  ])('grades %s %s', (name, best, totals, mods) => {
    const text = `Item Class: Waystones\nRarity: Rare\n${name}\nWaystone (Tier 15)\n--------\nMonster Level: 79\n${totals}\n--------\n${mods}\n`
    expect(grades(text)).toEqual(best === 'S' ? ['S', 'A', 'B'] : ['A', 'B'])
  })
  it('lets high rarity pay for Elemental Weakness: S', () => {
    const chaosStone = [
      'Item Class: Waystones\nRarity: Rare\nChaos Stone\nWaystone (Tier 15)\n--------\nWaystone Tier: 15',
      'Revives Available: 2\nItem Rarity: +53% (augmented)\nWaystone Drop Chance: +65% (augmented)\n--------',
      'Monsters deal 16(15-19)% of Damage as Extra Chaos',
      'Players are periodically Cursed with Elemental Weakness',
      'Monsters gain 15(12-25)% of maximum Life as Extra maximum Energy Shield',
      'Area has patches of Chilled Ground',
    ].join('\n')
    expect(grades(chaosStone)).toEqual(['S', 'A', 'B'])
  })
})

describe('map grades in Chinese', () => {
  const cn = makeCnText(cnData)
  // Each mod's official Chinese, plus the desecrated pair and the waystone's other lines.
  const texts = new Map<number, string>(WAYSTONE_MODS.map((m) => [m.id, m.text.split('|').map(cn.mod).join('\n')]))
  texts.set(-1, '每 10 秒中，玩家及其召唤生物有 3 秒不能造成伤害')
  texts.set(-2, '玩家击败稀有或传奇怪物后\n被打上死亡印记，持续 # 秒')
  // Everything on a copied waystone except its mods: name, totals, item level, description.
  const otherLines = cnWaystone
    .split('--------')
    .filter((_, i) => i !== 3)
    .join('\n')

  it('has a fragment for every mod, found in that mod and in no other line', () => {
    for (const [id, zh] of texts) {
      const frag = WAYSTONE_ZH[id]
      expect(frag, zh).toBeDefined()
      expect(zh, frag).toContain(frag)
      for (const [other, text] of texts) if (other !== id) expect(text, `${frag} in ${text}`).not.toContain(frag)
      expect(otherLines, frag).not.toContain(frag)
    }
  })

  const s = gradeSearches(DEFAULT_THRESHOLDS, 'zh')
  const grades = (item: string) =>
    Object.entries(s)
      .filter(([, q]) => stashSearchMatches(q, item))
      .map(([g]) => g)
  const waystoneZh = (rarity: number, mods: string[], pack?: number): string =>
    `物品类别: 引路石\n稀有度: 稀有\n扭曲之路\n引路石（ 15 阶）\n--------\n物品稀有度: +${rarity}% (augmented)\n${pack === undefined ? '' : `怪物群规模: +${pack}% (augmented)\n`}--------\n${mods.join('\n')}\n`

  it('keeps every search inside the stash search limit', () => {
    for (const [grade, q] of Object.entries(s)) expect(q.length, grade).toBeLessThanOrEqual(250)
  })
  it('grades Chinese waystones like English ones', () => {
    expect(grades(waystoneZh(50, ['怪物造成等同于 17% 伤害的额外火焰伤害']))).toEqual(['S', 'A', 'B'])
    expect(grades(waystoneZh(5, ['怪物生命总增 20%'], 26))).toEqual(['B'])
    expect(grades(waystoneZh(5, ['怪物受到的诅咒效果总增 -40%']))).toEqual([])
    const crit = texts.get(355009668) as string
    expect(grades(waystoneZh(14, [crit]))).toEqual(['trash'])
    expect(grades(waystoneZh(50, [crit]))).toEqual(['S', 'A', 'B'])
    expect(grades(waystoneZh(50, [texts.get(1522418316) as string]))).toEqual(['S', 'A', 'B'])
    expect(grades(waystoneZh(50, ['玩家周期性受到元素要害诅咒']))).toEqual(['S', 'A', 'B'])
  })
  it('grades a real copied Chinese waystone', () => {
    // +52% rarity pays for its Elemental Weakness: S.
    expect(grades(cnWaystone)).toEqual(['S', 'A', 'B'])
  })
})
