import { describe, expect, it } from 'vitest'
import cnData from '@shared/data/cn/cn-data.json'
import { makeCnText } from './cn-text'

const cn = makeCnText(cnData)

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
    expect(cn.mod('+18% to Fire Resistance (rune)')).toBe('火焰抗性 +18% (rune)')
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
