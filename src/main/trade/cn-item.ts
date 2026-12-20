// Turns an item copied from the Simplified Chinese (Tencent) client into the English copy text the
// rest of Scalpel reads, using the game's official Chinese wording (src/shared/data/cn, built by
// scripts/sync-cn-data.mjs). Lines it can't place (flavour text, unknown mods) stay in Chinese.
import cnData from '@shared/data/cn/cn-data.json'
import { getItemClasses } from '@shared/data/items/item-classes'

const L = cnData.labels as Record<string, string>
const ITEMS = cnData.items as Record<string, string>

/** Chinese label key -> English label, for "Label: value" property lines. */
const PROPERTY: Record<string, string> = {
  ITEM_CLASS: 'Item Class: ',
  RARITY: 'Rarity: ',
  ITEM_LEVEL: 'Item Level: ',
  GEM_LEVEL: 'Level: ',
  STACK_SIZE: 'Stack Size: ',
  SOCKETS: 'Sockets: ',
  QUALITY: 'Quality: ',
  PHYSICAL_DAMAGE: 'Physical Damage: ',
  ELEMENTAL_DAMAGE: 'Elemental Damage: ',
  LIGHTNING_DAMAGE: 'Lightning Damage: ',
  COLD_DAMAGE: 'Cold Damage: ',
  FIRE_DAMAGE: 'Fire Damage: ',
  CRIT_CHANCE: 'Critical Hit Chance: ',
  ATTACK_SPEED: 'Attacks per Second: ',
  RELOAD_SPEED: 'Reload Time: ',
  ARMOUR: 'Armour: ',
  EVASION: 'Evasion Rating: ',
  ENERGY_SHIELD: 'Energy Shield: ',
  BLOCK_CHANCE: 'Block chance: ',
  AREA_LEVEL: 'Area Level: ',
  CHARM_SLOTS: 'Charm Slots: ',
  BASE_SPIRIT: 'Spirit: ',
  PRICE_NOTE: 'Note: ',
  WAYSTONE_TIER: 'Waystone Tier: ',
  WAYSTONE_REVIVES: 'Revives Available: ',
  WAYSTONE_PACK_SIZE: 'Monster Pack Size: ',
  WAYSTONE_MAGIC_MONSTERS: 'Magic Monsters: ',
  WAYSTONE_RARE_MONSTERS: 'Rare Monsters: ',
  WAYSTONE_DROP_CHANCE: 'Waystone Drop Chance: ',
  WAYSTONE_RARITY: 'Item Rarity: ',
  WAYSTONE_MONSTER_RARITY: 'Monster Rarity: ',
  WAYSTONE_EFFECTIVENESS: 'Monster Effectiveness: ',
}
const PROPERTIES = Object.entries(PROPERTY)
  .map(([key, en]) => [L[key], en] as const)
  .concat([[`${L.WAYSTONE_MONSTER_LEVEL}: `, 'Monster Level: ']])
  .filter(([zh]) => zh)
  // Longest first, so "物品稀有度: " wins over "稀有度: ".
  .sort((a, b) => b[0].length - a[0].length)

const WHOLE_LINE: Record<string, string> = {
  [L.CORRUPTED]: 'Corrupted',
  [L.MIRRORED]: 'Mirrored',
  [L.SANCTIFIED]: 'Sanctified',
  [L.FRACTURED_ITEM]: 'Fractured Item',
  [L.UNMODIFIABLE]: 'Unmodifiable',
  [L.DOUBLE_CORRUPTED]: 'Twice Corrupted',
  未鉴定: 'Unidentified',
}

const RARITY: Record<string, string> = {
  [L.RARITY_NORMAL]: 'Normal',
  [L.RARITY_MAGIC]: 'Magic',
  [L.RARITY_RARE]: 'Rare',
  [L.RARITY_UNIQUE]: 'Unique',
  [L.RARITY_GEM]: 'Gem',
  [L.RARITY_CURRENCY]: 'Currency',
  [L.RARITY_DIVCARD]: 'Divination Card',
  [L.RARITY_QUEST]: 'Quest',
}

const HEADER_WORDS: Record<string, string> = {
  [L.PREFIX_MODIFIER]: 'Prefix Modifier',
  [L.SUFFIX_MODIFIER]: 'Suffix Modifier',
  [L.IMPLICIT_MODIFIER]: 'Implicit Modifier',
  [L.UNIQUE_MODIFIER]: 'Unique Modifier',
  [L.CORRUPTED_IMPLICIT]: 'Corruption Implicit Modifier',
  [L.FRACTURED_MODIFIER]: 'Fractured',
  [L.DESECRATED_MODIFIER]: 'Desecrated',
  [L.CRAFTED_MODIFIER]: 'Crafted',
}

const TAGS: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(L)
      .filter(([k]) => k.endsWith('_TAG'))
      .map(([k, zh]) => [
        zh,
        k
          .slice(0, -4)
          .toLowerCase()
          .replace(/(^|_)(\w)/g, (_, sep, c) => (sep ? ' ' : '') + c.toUpperCase()),
      ]),
  ),
  // Tags the labels file doesn't list.
  伤害: 'Damage',
  元素: 'Elemental',
  暴击: 'Critical',
  异常状态: 'Ailment',
  抗性: 'Resistance',
  宝石: 'Gem',
  咒符: 'Charm',
  药剂: 'Flask',
}

const NUM = String.raw`[+-]?\d+(?:\.\d+)?`
/** A rolled value with its range, "27 (20-30)": value, then the range in English form. */
const ROLL = new RegExp(String.raw`(${NUM}) \((${NUM})-(${NUM})\)`, 'g')

interface ModPattern {
  re: RegExp
  en: string
  negated: boolean
}
let modPatterns: ModPattern[] | null = null
function patterns(): ModPattern[] {
  modPatterns ??= (cnData.stats as [string, string, number][])
    .map(([zh, en, neg]) => ({
      re: new RegExp(`^${zh.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/#/g, `(${NUM})`)}$`),
      en,
      negated: neg === 1,
    }))
    // Chinese words "Global" mods the same as the item's own (local) ones; the local wording is what
    // a weapon or armour piece shows, so it is tried first.
    .sort((a, b) => Number(a.en.includes('Global')) - Number(b.en.includes('Global')))
  return modPatterns
}

/** One mod line (or two joined with \n) in English, or null when no official wording matches. */
function translateMod(line: string): string | null {
  const suffix =
    line.match(/( \((?:augmented|rune|fire|cold|lightning|chaos|crafted|desecrated|implicit)\))$/)?.[1] ?? ''
  let body = suffix ? line.slice(0, -suffix.length) : line
  let tail = suffix
  if (body.endsWith(L.UNSCALABLE_VALUE)) {
    body = body.slice(0, -L.UNSCALABLE_VALUE.length)
    tail = ' — Unscalable Value' + tail
  }
  const ranges: string[] = []
  const plain = body.replace(ROLL, (_, v, lo, hi) => {
    ranges.push(`(${lo}-${hi})`)
    return `${v}\u0000${ranges.length - 1}\u0000`
  })
  const bare = plain.replace(/\u0000\d+\u0000/g, '')
  for (const p of patterns()) {
    const m = p.re.exec(bare)
    if (!m) continue
    const holes = p.en.split('#').length - 1
    if (holes !== m.length - 1) continue
    // Each captured value, with its range when the copy showed one.
    const tagged = [...plain.matchAll(new RegExp(`(${NUM})(?:\u0000(\\d+)\u0000)?`, 'g'))]
    const values = m.slice(1).map((v) => {
      const t = tagged.find((x) => x[1] === v && x[2] !== undefined)
      return t ? `${v}${ranges[Number(t[2])]}` : v
    })
    let i = 0
    let en = p.en.replace(/#/g, () => values[i++])
    // ponytail: the data only has the "increased"/"more" English, so the "reduced"/"less" Chinese
    // wording swaps the first such word; a mod worded some other way keeps the positive text.
    if (p.negated) en = en.replace(/\bincreased\b/, 'reduced').replace(/\bmore\b/, 'less')
    // Chinese writes some "less" mods as "more -40 (50-40)%"; English reads "40(40-50)% less".
    if (/\b(less|reduced)\b/.test(en))
      en = en.replace(
        new RegExp(`-(\\d+(?:\\.\\d+)?)\\((${NUM})-(${NUM})\\)|-(\\d+(?:\\.\\d+)?)`, 'g'),
        (_, v, a, b, bare) => {
          if (bare !== undefined) return bare
          const [lo, hi] = [Math.abs(Number(a)), Math.abs(Number(b))].sort((x, y) => x - y)
          return `${v}(${lo}-${hi})`
        },
      )
    return en + tail
  }
  return null
}

function translateHeader(line: string): string {
  const inner = line.slice(2, -2)
  const [head, tags] = inner.split(' — ')
  let out = head.replace(/\(等阶：(\d+)\)/, '(Tier: $1)').replace(/\(等级：(\d+)\)/, '(Rank: $1)')
  for (const [zh, en] of Object.entries(HEADER_WORDS)) if (zh) out = out.replace(zh, en)
  const enTags = (tags ?? '')
    .split(/[,，]\s*/)
    .map((t) => TAGS[t.trim()])
    .filter(Boolean)
  return `{ ${out}${enTags.length ? ` — ${enTags.join(', ')}` : ''} }`
}

function translateRequires(rest: string): string {
  const parts = rest.split(/[,，]\s*/).map((p) => {
    const unmet = p.includes('(unmet)') ? ' (unmet)' : ''
    const n = p.match(/\d+/)?.[0] ?? ''
    if (p.includes('等级')) return `Level ${n}${unmet}`
    if (p.includes('力量')) return `${n}${unmet} Str`
    if (p.includes('敏捷')) return `${n}${unmet} Dex`
    if (p.includes('智慧')) return `${n}${unmet} Int`
    return p
  })
  return `Requires: ${parts.join(', ')}`
}

/** English base for a name line: an exact name, a waystone "引路石（ 14 阶）", or the base inside a
 *  magic item's name. */
function baseName(line: string): string | undefined {
  if (ITEMS[line]) return ITEMS[line]
  const way = line.match(/^(.+?)（\s*(\d+)\s*阶）$/)
  if (way && ITEMS[way[1]]) return `${ITEMS[way[1]]} (Tier ${way[2]})`
  let best = ''
  for (const zh of Object.keys(ITEMS)) if (zh.length > best.length && line.includes(zh)) best = zh
  return best ? ITEMS[best] : undefined
}

let classByBase: Map<string, string> | null = null
function itemClassOf(base: string | undefined, rarity: string, fallback: string): string {
  if (!classByBase) {
    classByBase = new Map()
    for (const [cls, info] of Object.entries(getItemClasses(2)))
      for (const b of info.bases ?? []) classByBase.set(b.name, cls)
  }
  if (base && classByBase.has(base)) return classByBase.get(base)!
  if (base?.startsWith('Waystone')) return 'Waystones'
  if (rarity === 'Currency') return 'Stackable Currency'
  if (rarity === 'Gem') return 'Skill Gems'
  return fallback
}

export function isCnItem(text: string): boolean {
  return text.startsWith(L.ITEM_CLASS)
}

/** English copy text for a Chinese copied item; any other text comes back unchanged. */
export function translateCnItem(text: string): string {
  if (!isCnItem(text)) return text
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let rarity = ''
  let classLine = -1
  let classZh = ''
  let base: string | undefined
  let nameLines: string[] | null = null
  let inMod = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const t = line.trim()
    if (t.startsWith('--------')) {
      if (nameLines) {
        // Name block: [name, base] for rares and uniques, [base] otherwise.
        if (nameLines.length >= 2) {
          const [name, b] = nameLines
          base = baseName(b)
          out.push(rarity === 'Unique' ? (ITEMS[name] ?? name) : name, base ?? b)
        } else if (nameLines.length === 1) {
          base = baseName(nameLines[0])
          out.push(base ?? nameLines[0])
        }
        nameLines = null
      }
      inMod = false
      out.push(line)
      continue
    }
    if (nameLines) {
      nameLines.push(t)
      continue
    }
    if (t.startsWith(L.ITEM_CLASS)) {
      classLine = out.length
      classZh = t.slice(L.ITEM_CLASS.length)
      out.push('')
      continue
    }
    if (t.startsWith(L.RARITY) && !t.startsWith(L.WAYSTONE_RARITY)) {
      const zh = t.slice(L.RARITY.length)
      rarity = RARITY[zh] ?? zh
      out.push(`Rarity: ${rarity}`)
      nameLines = []
      continue
    }
    if (t.startsWith('{ ') && t.endsWith(' }')) {
      inMod = true
      out.push(translateHeader(t))
      continue
    }
    if (WHOLE_LINE[t]) {
      out.push(WHOLE_LINE[t])
      continue
    }
    const req = t.match(/^需求[：:]\s*(.*)$/)
    if (req) {
      out.push(translateRequires(req[1]))
      continue
    }
    const prop = PROPERTIES.find(([zh]) => t.startsWith(zh))
    if (prop) {
      let value = t.slice(prop[0].length)
      if (prop[1] === 'Reload Time: ') value = value.replace(/ 秒$/, '')
      out.push(prop[1] + value)
      continue
    }
    if (t.startsWith(L.GRANTS_SKILL)) {
      const skill = t
        .slice(L.GRANTS_SKILL.length)
        .replace(/^等级 (\d+) (.+)$/, (_, n, s) => `Level ${n} ${ITEMS[s] ?? s}`)
      out.push(`Grants Skill: ${skill}`)
      continue
    }
    // Mod lines: under a header, or a header-less rune/implicit section.
    const one = translateMod(t)
    if (one !== null) {
      out.push(one)
      continue
    }
    if (inMod && i + 1 < lines.length) {
      const two = translateMod(`${t}\n${lines[i + 1].trim()}`)
      if (two !== null) {
        out.push(two)
        i++
        continue
      }
    }
    out.push(line)
  }
  if (classLine >= 0) out[classLine] = `Item Class: ${itemClassOf(base, rarity, classZh)}`
  return out.join('\n')
}
