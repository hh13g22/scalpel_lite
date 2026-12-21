import { describe, expect, it } from 'vitest'
import { WAYSTONE_MODS } from '@shared/data/regex/waystone-mods'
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
  it('lets annoying mods into S and dangerous ones into A', () => {
    expect(grades(waystone(50, ANNOYING))).toEqual(['S', 'A', 'B'])
    expect(grades(waystone(50, DANGEROUS))).toEqual(['A', 'B'])
    expect(grades(waystone(50, ANNOYING, DANGEROUS))).toEqual(['A', 'B'])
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
  const waystoneZh = (rarity: number, ...mods: string[]): string =>
    `物品类别: 引路石\n稀有度: 稀有\n扭曲之路\n引路石（ 15 阶）\n--------\n物品稀有度: +${rarity}% (augmented)\n--------\n${mods.join('\n')}\n`

  it('keeps every search inside the stash search limit', () => {
    for (const [grade, q] of Object.entries(s)) expect(q.length, grade).toBeLessThanOrEqual(250)
  })
  it('grades Chinese waystones like English ones', () => {
    expect(grades(waystoneZh(50, '怪物受到的诅咒效果总增 -40%'))).toEqual(['S', 'A', 'B'])
    expect(grades(waystoneZh(50, '怪物生命总增 20%'))).toEqual(['S', 'A', 'B'])
    expect(grades(waystoneZh(50, '怪物造成等同于 17% 伤害的额外火焰伤害'))).toEqual(['A', 'B'])
    expect(grades(waystoneZh(50, '玩家周期性受到元素要害诅咒'))).toEqual(['trash'])
    expect(grades(waystoneZh(24, '怪物受到的诅咒效果总增 -40%'))).toEqual(['trash'])
  })
  it('grades a real copied Chinese waystone', () => {
    // +52% rarity, but Elemental Weakness is deadly.
    expect(grades(cnWaystone)).toEqual(['trash'])
  })
})
