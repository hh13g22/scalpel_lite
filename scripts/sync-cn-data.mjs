// Builds src/shared/data/cn/cn-data.json: the official Simplified Chinese (Tencent client) text for
// item names, mods and copy-text labels, each paired with its English text. Source: the
// Exiled-Exchange-2-CN fork (MIT, github.com/FincerDW/Exiled-Exchange-2-CN), which extracts it from
// the game's files. The JS labels file is read as text, never run.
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

// Mods: [Chinese pattern with #, English pattern with #, 1 when the Chinese wording is the negated
// ("reduced"/"less") form]. Option mods (a fixed value naming e.g. which skills) are left out: their
// English needs the option's name, which this data doesn't carry.
const stats = []
for (const entry of ndjson(await get('stats.ndjson'))) {
  for (const s of entry.stats ?? [entry]) {
    for (const m of s.matchers ?? []) {
      if (!m.string || m.advanced || m.value !== undefined) continue
      stats.push([m.string, s.ref, m.negate ? 1 : 0])
    }
  }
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
console.log(`items ${Object.keys(items).length}, mods ${stats.length}, labels ${Object.keys(labels).length}`)
