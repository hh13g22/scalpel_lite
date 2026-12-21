import { WAYSTONE_MODS, type WaystoneMod } from '@shared/data/regex/waystone-mods'
import { buildWaystoneRegex } from './waystone-engine'
import { generateNumberRegex } from './waystone-number-regex'

/** How much a waystone mod threatens the player. My call from player reports, not GGG data:
 *  deadly = one-shots or bricks most builds, dangerous = hurts, annoying = slows, free = nothing.
 *  ponytail: hand-kept by poe2.re mod id; a new mod fails the "rates every mod" test. */
export type Danger = 'deadly' | 'dangerous' | 'annoying' | 'free'

export const WAYSTONE_DANGER: Record<number, Danger> = {
  355009668: 'deadly', // Monster crit chance + crit damage bonus
  [-1486983403]: 'deadly', // Monster damage penetrates elemental resistances
  1522418316: 'deadly', // -#% maximum player resistances
  [-1315426303]: 'deadly', // Players have less recovery of life and ES
  [-1922408793]: 'deadly', // Cursed with Elemental Weakness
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
  [-1]: '不能造成伤害',
  [-2]: '死亡印记',
}

/** Language of the game client the search is typed into. */
export type SearchLang = 'en' | 'zh'

/** The Item Rarity total line, as each client prints it ("Item Rarity: +34%", "物品稀有度: +34%"). */
const RARITY_LINE: Record<SearchLang, string> = { en: 'm rar', zh: '物品稀有度' }

export interface GradeThresholds {
  /** Minimum Item Rarity % for each grade. */
  s: number
  a: number
  b: number
}

export const DEFAULT_THRESHOLDS: GradeThresholds = { s: 45, a: 35, b: 25 }

export type Grade = 'S' | 'A' | 'B' | 'trash'

const avoiding = (levels: Danger[], lang: SearchLang): WaystoneMod[] =>
  [...WAYSTONE_MODS.filter((m) => levels.includes(WAYSTONE_DANGER[m.id])), ...DEADLY_EXTRA].map((m) =>
    lang === 'zh' ? { ...m, regex: WAYSTONE_ZH[m.id] } : m,
  )

function search(minRarity: number, avoid: WaystoneMod[], lang: SearchLang): string {
  // The engine only knows the English rarity line, so the Chinese one is added here.
  const rarity = lang === 'zh' ? ` "${RARITY_LINE.zh}.*${generateNumberRegex(String(minRarity), false, true)}%"` : ''
  return buildSearch(lang === 'zh' ? 0 : minRarity, avoid) + rarity
}

function buildSearch(minRarity: number, avoid: WaystoneMod[]): string {
  return buildWaystoneRegex({
    mods: avoid,
    tier: { min: 1, max: 16 },
    corruption: { corrupted: false, uncorrupted: false },
    rarity: { normal: false, magic: false, rare: false },
    revives: { min: 0, max: 6 },
    qualifiers: { delirious: false, anyPack: false },
    quantities: { packSize: 0, monsterEffectiveness: 0, monsterRarity: 0, itemRarity: minRarity, dropChance: 0 },
    selections: {
      want: new Set(),
      avoid: new Set(avoid.map((m) => m.id)),
      wantMode: 'any',
      wantValues: {},
      avoidValues: {},
    },
    round10: false,
    over100: true,
  }).replace(/\s+/g, ' ')
}

/** Item Rarity values 0..n-1 as a regex alternation, e.g. 25 -> "\d|1\d|2[0-4]". */
function below(n: number): string {
  const tens = Math.floor((n - 1) / 10)
  const last = (n - 1) % 10
  const parts = [tens > 0 ? '\\d' : `[0-${last}]`]
  if (tens > 1) parts.push(tens === 2 ? '1\\d' : `[1-${tens - 1}]\\d`)
  if (tens > 0) parts.push(`${tens}[0-${last}]`)
  return parts.join('|')
}

/** One stash search per grade. All need their rarity and no deadly mod; S also allows no dangerous
 *  mod (annoying ones are fine: a high-rarity waystone is rarely harmless). Trash is everything
 *  under B: low rarity or any deadly mod. */
export function gradeSearches(t: GradeThresholds, lang: SearchLang = 'en'): Record<Grade, string> {
  const deadly = avoiding(['deadly'], lang).map((m) => m.regex)
  return {
    S: search(t.s, avoiding(['deadly', 'dangerous'], lang), lang),
    A: search(t.a, avoiding(['deadly'], lang), lang),
    B: search(t.b, avoiding(['deadly'], lang), lang),
    trash: `"${RARITY_LINE[lang]}.*\\+(${below(t.b)})%|${deadly.join('|')}"`,
  }
}
