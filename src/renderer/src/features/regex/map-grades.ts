import { WAYSTONE_MODS, type WaystoneMod } from '@shared/data/regex/waystone-mods'
import { generateNumberRegex } from './waystone-number-regex'

/** How much a waystone mod threatens the player. My call from player reports, not GGG data:
 *  deadly = one-shots or bricks many builds, dangerous = hurts, annoying = slows, free = nothing.
 *  Only deadly matters to the grades, and only on a map too poor for a B: that map is Trash.
 *  ponytail: hand-kept by poe2.re mod id; a new mod fails the "rates every mod" test. */
export type Danger = 'deadly' | 'dangerous' | 'annoying' | 'free'

export const WAYSTONE_DANGER: Record<number, Danger> = {
  355009668: 'deadly', // Monster crit chance + crit damage bonus
  [-1486983403]: 'deadly', // Monster damage penetrates elemental resistances
  1522418316: 'deadly', // -#% maximum player resistances
  [-1315426303]: 'deadly', // Players have less recovery of life and ES
  [-1922408793]: 'dangerous', // Cursed with Elemental Weakness: lowers resistances, which overcapped res absorbs
  457744569: 'dangerous', // Increased monster damage
  [-1591080103]: 'dangerous', // Extra fire
  [-1591163897]: 'dangerous', // Extra cold
  632224647: 'dangerous', // Extra lightning
  [-2081659203]: 'dangerous', // Extra chaos
  [-2044821837]: 'dangerous', // Ignited ground
  990634028: 'dangerous', // Shocked ground
  1449881570: 'dangerous', // Poison on hit
  258500777: 'dangerous', // Bleeding on hit
  [-1041278836]: 'dangerous', // Armour break
  803825999: 'dangerous', // Stun buildup
  1778319603: 'annoying', // More monster life
  362137131: 'annoying', // Monster elemental resistances
  525934570: 'annoying', // Chilled ground
  1498656041: 'annoying', // Elemental ailment application
  472015170: 'annoying', // Armoured
  897836482: 'annoying', // Evasive
  [-1024503212]: 'annoying', // Life as extra energy shield
  1208109589: 'annoying', // Accuracy
  [-935484485]: 'annoying', // Attack, cast and movement speed
  [-1323891900]: 'annoying', // Stun and ailment threshold
  888732093: 'annoying', // Cursed with Enfeeble
  [-2138218511]: 'annoying', // Cursed with Temporal Chains
  962514212: 'annoying', // Reduced flask charges
  595280103: 'annoying', // Less cooldown recovery
  1985506203: 'free', // Less effect of curses on monsters
  [-1124567907]: 'free', // Monsters take less extra crit damage
  [-1001]: 'dangerous', // Monsters fire additional projectiles (1.0)
  [-1002]: 'annoying', // Rare monsters have an additional modifier (1.0)
}

/** Desecrated mods missing from poe2.re's list, as stash-search fragments: "deal no damage
 *  for 3 out of every 10 seconds" and "Marked for Death". Both deadly. */
const DEADLY_EXTRA: WaystoneMod[] = ['deal no d', 'ked for d'].map((regex, i) => ({
  id: -1 - i,
  regex,
  text: regex,
  affix: 'SUFFIX',
  ranges: [],
  values: [],
  tags: [],
}))

/** Stash-search fragments for the Chinese (Tencent) client: a noun phrase from each mod's official
 *  Chinese text that no other waystone line contains, never including a verb (提高/降低/总增/总降)
 *  whose wording isn't certain. Checked against the Chinese data in map-grades.test.ts. */
export const WAYSTONE_ZH: Record<number, string> = {
  1522418316: '抗性上限',
  457744569: '怪物伤害提高',
  1985506203: '诅咒效果',
  1778319603: '怪物生命',
  362137131: '的元素抗性',
  525934570: '冰缓地面',
  [-2044821837]: '点燃地面',
  990634028: '感电地面',
  [-1486983403]: '伤害穿透',
  1498656041: '元素异常',
  472015170: '具有护甲',
  897836482: '具有闪避',
  [-1041278836]: '粉碎护甲',
  [-2081659203]: '额外混沌',
  [-1591163897]: '额外冰霜',
  [-1591080103]: '额外火焰',
  632224647: '额外闪电',
  [-1024503212]: '额外能量护盾',
  258500777: '造成流血',
  1449881570: '造成中毒',
  1208109589: '命中值',
  [-935484485]: '移动速度',
  355009668: '怪物暴击',
  803825999: '晕眩积蓄',
  [-1323891900]: '晕眩阈值',
  [-1124567907]: '受到的暴击',
  [-1922408793]: '元素要害',
  888732093: '衰弱诅咒',
  [-2138218511]: '时空锁链',
  962514212: '药剂充能',
  595280103: '冷却回复',
  [-1315426303]: '护盾总回复',
  [-1001]: '额外投射物',
  [-1002]: '额外具有',
  [-1]: '不能造成伤害',
  [-2]: '死亡印记',
}

/** Language of the game client the search is typed into. */
export type SearchLang = 'en' | 'zh'

/** The reward lines a waystone shows, each as a short piece of its line in each client
 *  ("Item Rarity: +34%", "Monster Rarity: +23%", "Pack Size: +17%"). */
const LINES: Record<SearchLang, Record<keyof Reward, string>> = {
  en: { rarity: 'm rar', monsterRarity: 'er rar', packSize: 'ack siz' },
  zh: { rarity: '物品稀有度', monsterRarity: '怪物稀有度', packSize: '怪物群规模' },
}

/** Minimum % on each reward line; meeting any one is enough. 0 leaves that line out. */
export interface Reward {
  rarity: number
  monsterRarity: number
  packSize: number
}

export interface GradeThresholds {
  s: Reward
  a: Reward
  b: Reward
}

export const DEFAULT_THRESHOLDS: GradeThresholds = {
  s: { rarity: 40, monsterRarity: 0, packSize: 0 },
  a: { rarity: 25, monsterRarity: 0, packSize: 0 },
  b: { rarity: 15, monsterRarity: 20, packSize: 12 },
}

export type Grade = 'S' | 'A' | 'B' | 'trash'

const atLeast = (n: number): string => generateNumberRegex(String(n), false, true)

/** Item Rarity decides the grade: no mod keeps a rich map out of S, A or B (the user runs +31% to
 *  +53% maps with penetration or less recovery, and wants them graded by their rarity). Below B,
 *  a deadly mod makes the map Trash; without one it is C, which has no search of its own.
 *  The game matches each term against one line at a time, so "this mod is fine from 40% rarity"
 *  can't be written: a mod is either ignored by a grade or bars every map that has it. */
export function gradeSearches(t: GradeThresholds, lang: SearchLang = 'en'): Record<Grade, string> {
  const deadly = [...WAYSTONE_MODS.filter((m) => WAYSTONE_DANGER[m.id] === 'deadly'), ...DEADLY_EXTRA]
    .map((m) => (lang === 'zh' ? WAYSTONE_ZH[m.id] : m.regex))
    .join('|')
  const line = LINES[lang]
  // Every line turned off: any waystone will do.
  const reward = (r: Reward): string =>
    (Object.keys(line) as (keyof Reward)[])
      .filter((k) => r[k] > 0)
      .map((k) => `${line[k]}.*${atLeast(r[k])}%`)
      .join('|') || (lang === 'zh' ? '引路石' : 'waystone')
  return {
    S: `"${reward(t.s)}"`,
    A: `"${reward(t.a)}"`,
    B: `"${reward(t.b)}"`,
    trash: `"${deadly}" "!${reward(t.b)}"`,
  }
}
