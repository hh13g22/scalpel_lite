// Builds src/shared/data/cn/cn-data.json: the official Simplified Chinese (Tencent client) text for
// item names, mods and copy-text labels, each paired with its English text. Source: the
// Exiled-Exchange-2-CN fork (MIT, github.com/FincerDW/Exiled-Exchange-2-CN), which extracts it from
// the game's files, plus Tencent's public trade stat list (poe.game.qq.com) to pick the official
// wording. Gaps are filled from the English and Chinese trade stat lists (paired by stat id) and
// from poe2db's English and Chinese modifier pages (same mods in the same order).
// The JS labels file is read as text, never run.
import { mkdirSync, writeFileSync } from 'node:fs'

const BRANCH = process.argv[2] ?? 'cn/jianglin-chajia'
const BASE = `https://raw.githubusercontent.com/FincerDW/Exiled-Exchange-2-CN/${BRANCH}/renderer/public/data/cmn-Hans`

async function get(file) {
  const res = await fetch(`${BASE}/${file}`)
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
  return res.text()
}

const ndjson = (text) =>
  text
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))

// Items: Chinese name -> English name. The first entry wins when a name repeats.
const items = {}
for (const i of ndjson(await get('items.ndjson'))) {
  if (i.name && i.refName && !(i.name in items)) items[i.name] = i.refName
}

// Tencent's trade site wording per trade stat id: the official text, used to pick which Chinese
// wording to show when an English mod has several.
const tencent = new Map()
const tencentRes = await fetch('https://poe.game.qq.com/api/trade2/data/stats')
if (!tencentRes.ok) throw new Error(`Tencent stats: HTTP ${tencentRes.status}`)
for (const group of (await tencentRes.json()).result) for (const e of group.entries) tencent.set(e.id, e.text)
const plus = (t) => t.replace(/\+#/g, '#')

// Mods: [Chinese pattern with #, English pattern with #, 1 when the Chinese wording is the negated
// ("reduced"/"less") form, 1 for the wording to show for this English mod]. Option mods (a fixed
// value naming e.g. which skills) are left out: their English needs the option's name, which this
// data doesn't carry.
const stats = []
for (const entry of ndjson(await get('stats.ndjson'))) {
  for (const s of entry.stats ?? [entry]) {
    const usable = (s.matchers ?? []).filter((m) => m.string && !m.advanced && m.value === undefined)
    const official = Object.values(s.trade?.ids ?? {})
      .flat()
      .map((id) => tencent.get(id))
      .filter(Boolean)
      .map(plus)
    const positive = usable.filter((m) => !m.negate)
    const shown =
      positive.find((m) => official.includes(plus(m.string))) ??
      positive.find((m) => !m.string.startsWith('被辅助技能')) ??
      positive[0]
    for (const m of usable) stats.push([m.string, s.ref, m.negate ? 1 : 0, m === shown ? 1 : 0])
  }
}

// --- Gaps -------------------------------------------------------------------------------------
const VALUE = /[+-]?\([+-]?[\d.]+-[+-]?[\d.]+\)|[+-]?\d+(?:\.\d+)?/g
/** The pattern without the sign of its values: "+#" and "#" are the same mod. */
const keyOf = (en) => en.replace(/[+-]?#/g, '#').toLowerCase()
const known = new Set(stats.map(([, en]) => keyOf(en)))
const add = (zh, en) => {
  if (!/[\u4e00-\u9fff]/.test(zh) || known.has(keyOf(en))) return
  known.add(keyOf(en))
  stats.push([zh, en, 0, 1])
}

/** [Chinese, English] patterns of one mod, with {n} where Chinese orders the values differently. */
function patterns(zh, en) {
  const values = en.match(VALUE) ?? []
  const zhValues = zh.match(VALUE) ?? []
  const bare = (v) => v.replace(/^[+-](?=\()|^\+/, '')
  const free = values.map(bare)
  const order = zhValues.map((v) => {
    const i = free.indexOf(bare(v))
    if (i >= 0) free[i] = null
    return i
  })
  // A value on one side only can't be placed: leave the mod out rather than show a wrong number.
  if (order.includes(-1) || zhValues.length !== values.length) return null
  let i = 0
  const sequential = order.every((o, k) => o === k)
  return [zh.replace(VALUE, () => (sequential ? (i++, '#') : `{${order[i++]}}`)), en.replace(VALUE, '#')]
}

const clean = (html) =>
  html
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/[–—]/g, '-')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')

async function page(url) {
  // The trade site refuses clients that don't name themselves.
  const res = await fetch(url, { headers: { 'User-Agent': 'game-text-sync/1.0' } })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.text()
}

/** Every mod listed in a poe2db page's embedded JSON. */
function poe2dbMods(html) {
  const mods = []
  for (const m of html.matchAll(/"\w+":\[\{"Name"/g)) {
    const start = html.indexOf('[', m.index)
    let depth = 0
    let end = start
    for (let inString = false; end < html.length; end++) {
      const c = html[end]
      if (inString) {
        if (c === '\\') end++
        else if (c === '"') inString = false
      } else if (c === '"') inString = true
      else if (c === '[') depth++
      else if (c === ']' && --depth === 0) break
    }
    mods.push(...JSON.parse(html.slice(start, end + 1)))
  }
  return mods
}

const POE2DB = 'https://poe2db.tw'
const names = [
  ...new Set([...(await page(`${POE2DB}/us/Modifiers`)).matchAll(/href="\/us\/([^"#]+)#ModifiersCalc"/g)].map((m) => m[1])),
]
let paired = 0
// Four pages at a time: quick without hammering the site.
const queue = [...names]
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const [en, zh] = (await Promise.all(['us', 'cn'].map((l) => page(`${POE2DB}/${l}/${name}`)))).map(poe2dbMods)
      const same = (a, b) => a.Level === b.Level && String(a.ModFamilyList) === String(b.ModFamilyList)
      if (en.length !== zh.length || !en.every((m, i) => same(m, zh[i]))) {
        console.warn(`${name}: the English and Chinese lists differ, skipped`)
        continue
      }
      en.forEach((m, i) => {
        const pair = patterns(clean(zh[i].str), clean(m.str))
        if (pair) {
          add(...pair)
          paired++
        }
      })
    }
  }),
)

// What each omen does, without its opening "While this item is active in your inventory".
const omens = async (lang) =>
  new Map(
    [
      ...(await page(`${POE2DB}/${lang}/Omen`)).matchAll(
        /href="(Omen_[^"]+)">[^<]+<\/a>(?:(?!href=)[\s\S])*?<div class="explicitMod">([\s\S]*?)<\/div>/g,
      ),
    ].map((m) => [m[1], clean(m[2]).replace(/\n/g, lang === 'cn' ? '' : ' ')]),
  )
const [omensEn, omensZh] = await Promise.all(['us', 'cn'].map(omens))
for (const [id, en] of omensEn) {
  const zh = omensZh.get(id)
  const pair =
    zh &&
    patterns(
      zh.replace(/^当?此物品在你的(?:背包|物品栏)中激活时[，,]?\s*/, ''),
      en.replace(/^While this item is active in your inventory,? ?/, ''),
    )
  if (pair) add(...pair)
}

// The trade lists carry no values, so the order can only be trusted with one, or "# to #".
const tradeEn = JSON.parse(await page('https://www.pathofexile.com/api/trade2/data/stats'))
const plain = (t) => t.replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1')
for (const e of tradeEn.result.flatMap((g) => g.entries)) {
  const zh = tencent.get(e.id)
  const en = plain(e.text)
  const n = en.split('#').length - 1
  if (zh && zh.split('#').length - 1 === n && (n < 2 || (n === 2 && en.includes('# to #')))) add(plain(zh), en)
}

// Labels: only the plain `KEY: 'text',` lines of the generated labels file.
const labels = {}
for (const [, key, value] of (await get('client_strings.js')).matchAll(/^\s+([A-Z_0-9]+): '((?:[^'\\]|\\.)*)',$/gm)) {
  labels[key] = value.replace(/\\'/g, "'")
}

mkdirSync('src/shared/data/cn', { recursive: true })
writeFileSync(
  'src/shared/data/cn/cn-data.json',
  `${JSON.stringify({ source: `FincerDW/Exiled-Exchange-2-CN@${BRANCH} (MIT)`, labels, items, stats })}\n`,
)
console.log(`items ${Object.keys(items).length}, mods ${stats.length} (poe2db pairs ${paired}), labels ${Object.keys(labels).length}`)
