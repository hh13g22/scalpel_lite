import { describe, expect, it } from 'vitest'
import cnData from '@shared/data/cn/cn-data.json'
import ui from '@shared/data/cn/cn-ui.json'
import alloys from '@shared/data/crafting/alloys.json'
import { TABLET_MODS } from '@shared/data/regex/tablet-mods'
import { WAYSTONE_MODS } from '@shared/data/regex/waystone-mods'
import { buildCraft } from '../crafting/craft-model'
import { AVAILABLE_CURRENCIES, CURRENCIES, omensFor } from '../crafting/currency'
import { modData } from '../crafting/mod-data'
import { makeCnText } from './cn-text'

const cn = makeCnText(cnData, ui)

describe('English game text in official Chinese', () => {
  it('words a rolled mod the way the Chinese client copies it', () => {
    expect(cn.mod('+64(40-60) to maximum Life')).toBe('+64 (40-60) 生命上限')
    expect(cn.mod('Adds 25(25-29) to 43(37-45) Fire damage to Attacks')).toBe(
      '攻击附加 25 (25-29) - 43 (37-45) 基础火焰伤害',
    )
  })

  it('words tier ranges and the reduced form', () => {
    expect(cn.mod('(120-139)% increased Physical Damage')).toBe('物理伤害提高 (120-139)%')
    expect(cn.mod('10% reduced Attack Speed')).toBe('攻击速度降低 10%')
  })

  it('keeps the trailing notes the game adds', () => {
    expect(cn.mod('+18% to Fire Resistance (rune)')).toBe('火焰抗性 +18% (符文)')
  })

  it('leaves text it has no wording for alone', () => {
    expect(cn.mod('Something no item says')).toBe('Something no item says')
  })

  it('names items', () => {
    expect(cn.name('Headhunter')).toBe('猎首')
    expect(cn.name('Heavy Belt')).toBe('重革腰带')
    expect(cn.name('Not An Item')).toBe('Not An Item')
  })
})

describe('nothing in the crafter or the map lists stays English', () => {
  const t = cn
  // Tier and value letters aside, any English word left is a gap: add it to cn-ui.json.
  const gaps = (lines: string[]) => [...new Set(lines.map((l) => t.mod(l)).filter((l) => /[a-z]{3}/i.test(l)))]

  it('every mod that can be crafted', () => {
    const { mods, desecrated, corruptions, bloodforged, essences } = modData
    expect(
      gaps([
        ...[mods, desecrated, corruptions, bloodforged].flatMap((list) => (list ?? []).map((m) => m.text)),
        ...[...essences, ...alloys].flatMap((e) => e.targets.map((x) => x.text)),
      ]),
    ).toEqual([])
  })

  it('every waystone and tablet mod', () => {
    expect(gaps([...WAYSTONE_MODS, ...TABLET_MODS].map((m) => m.text.replace(/\|/g, '\n')))).toEqual([])
  })

  it('every currency, omen, material and what it says about an item', () => {
    const said: string[] = []
    const names: string[] = []
    const rare = (mods: string, extra = '') =>
      `Item Class: Rings\nRarity: Rare\nTest Loop\nSapphire Ring\n--------\nItem Level: 80\n--------\n${mods}${extra}`
    const pre = (i: number, line: string) => `{ Prefix Modifier "P${i}" (Tier: 3) }\n${line}\n`
    const suf = (i: number, line: string) => `{ Suffix Modifier "S${i}" (Tier: 3) }\n${line}\n`
    const three = `${pre(1, '+40(40-49) to maximum Life')}${pre(2, '+30(30-39) to maximum Mana')}${pre(3, '30(30-40)% increased Evasion Rating')}`
    const items = [
      'Item Class: Rings\nRarity: Normal\nSapphire Ring\n--------\nItem Level: 80',
      `Item Class: Rings\nRarity: Magic\nSapphire Ring\n--------\nItem Level: 80\n--------\n${pre(1, '+40(40-49) to maximum Life')}`,
      rare(three),
      rare(
        `${three}${suf(1, '+20(20-25)% to Fire Resistance')}${suf(2, '+20(20-25)% to Cold Resistance')}${suf(3, '+20(17-20) to Strength')}`,
      ),
      rare(three.replace('Prefix', 'Fractured Prefix')),
      rare(three, '--------\nCorrupted'),
      rare(three, '--------\nMirrored'),
    ]
    const omens = CURRENCIES.flatMap((c) => omensFor(c.id))
    for (const text of items)
      for (const c of AVAILABLE_CURRENCIES) {
        names.push(c.name)
        said.push(c.effect)
        for (const grade of c.grades ?? [undefined])
          for (const omen of [undefined, ...omensFor(c.id)])
            for (const mark of [undefined, 0, 3]) {
              const r = buildCraft(text, {
                currencies: [c.id],
                grades: grade ? { [c.id]: grade.id } : {},
                omens: omen ? [omen.name] : [],
                mark,
              })
              if (!r.ok) throw new Error(r.reason)
              const o = r.picked[0].outcome
              said.push(...Object.values(r.currencyErrors), ...r.sides.map((s) => s.title))
              said.push(
                ...[o.error, o.note, o.info, o.removal, grade?.label, grade?.tip].filter((s) => s !== undefined),
              )
              said.push(...(o.options ?? []).flatMap((x) => [x.detail ?? '', x.warning ?? '']))
              names.push(...(o.options ?? []).map((x) => x.name), ...(o.materials ?? []).map((x) => x.name))
              if (o.bone) names.push(o.bone.name)
            }
      }
    names.push(...omens.map((o) => o.name))
    expect(gaps([...said, ...omens.map((o) => o.effect)])).toEqual([])
    expect([...new Set(names)].filter((n) => /[a-z]{3}/i.test(t.text(n)))).toEqual([])
  })

  it('leaves item names in the trade filters alone, and translates the rest of the chips', () => {
    expect(t.mod('Sorrow Stinger')).toBe('Sorrow Stinger')
    for (const [en, zh] of [
      ['Rare', '稀有'],
      ['Corrupted', '已腐化'],
      ['2 Rune Sockets', '2 个符文插槽'],
      ['Quality: 20%', '品质：20%'],
      ['Energy Shield: 431 (20 quality)', '能量护盾：431 (20 品质)'],
      ['Total Elemental Resistance: 75', '总元素抗性：75'],
      ['Open Prefix (1)', '空前缀（1）'],
      ['Map contains 3 additional Shrines', '该区域包含3个额外的神龛'],
      ['Map contains an additional Shrine', '该区域包含1个额外的神龛'],
      ['+(9-15) to Dexterity', '+(9-15) 敏捷'],
    ])
      expect(t.mod(en)).toBe(zh)
  })
})
