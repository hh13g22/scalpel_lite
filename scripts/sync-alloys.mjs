// Builds src/shared/data/crafting/alloys.json: the Expedition alloys, with the modifier each one
// guarantees per item class. Which item gets which modifier comes from poe2db's alloy pages, the
// exact text, side and groups from the RePoE export of the game files.
//
// Usage: node scripts/sync-alloys.mjs
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const DATA = new URL('../src/shared/data/crafting/', import.meta.url)
const OUTPUT = fileURLToPath(new URL('alloys.json', DATA))
const ALLOYS = ['Runic Alloy', 'Adaptive Alloy', 'Protective Alloy', 'Expansive Alloy', 'Swift Alloy',
  'Cyclonic Alloy', 'Prismatic Alloy', 'Mystic Alloy', 'Sovereign Alloy', 'Celestial Alloy',
  'Transcendent Alloy', "The Runebinder's Alloy", "The Runefather's Alloy"]
/** poe2db's plural class names that aren't our class + "s". */
const CLASSES = { Staves: 'Staff', Foci: 'Focus', Quarterstaves: 'Warstaff', Traps: 'TrapTool',
  'Tower Shields': 'TowerShield', 'Crest Shields': 'CrestShield', Gloves: 'Gloves', Boots: 'Boots' }
const { bases } = JSON.parse(await readFile(new URL('mod-data.json', DATA), 'utf8'))
const known = new Set(Object.values(bases).map((b) => b.itemClass))

const get = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.text()
}
const clean = (html) =>
  html
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[–—\uFFFD]/g, '-')
    .trim()
/** Same modifier whatever the order of its lines. */
const key = (text) => text.split('\n').map((l) => l.trim()).sort().join('\n')

const mods = new Map()
for (const [id, mod] of Object.entries(JSON.parse(await get('https://repoe-fork.github.io/poe2/mods.min.json')))) {
  if (!id.startsWith('Alloy')) continue
  const text = mod.text.replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1')
  mods.set(key(text), { text, kind: mod.generation_type, type: mod.type, groups: mod.groups })
}

const alloys = []
for (const name of ALLOYS) {
  const page = await get(`https://poe2db.tw/us/${name.replace(/'/g, '').replace(/ /g, '_')}`)
  const targets = new Map()
  for (const [, row] of page.matchAll(/<tr>(.*?)<\/tr>/gs)) {
    const cells = [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map((c) => clean(c[1]))
    if (cells.length !== 4 || !/^(Prefix|Suffix)$/.test(cells[2])) continue
    const mod = mods.get(key(cells[1]))
    if (!mod || mod.kind !== cells[2].toLowerCase()) throw new Error(`${name}: no game modifier for "${cells[1]}"`)
    const target = targets.get(mod) ?? { classes: [], ...mod }
    const itemClass = CLASSES[cells[0]] ?? cells[0].replace(/s$/, '')
    if (!known.has(itemClass)) throw new Error(`${name}: unknown item class "${cells[0]}"`)
    target.classes.push(itemClass)
    targets.set(mod, target)
  }
  if (!targets.size) throw new Error(`${name}: no modifier found, page layout changed?`)
  alloys.push({ name, targets: [...targets.values()] })
}
await writeFile(OUTPUT, `${JSON.stringify(alloys, null, 1)}\n`)
console.log(`Wrote ${alloys.length} alloys -> ${OUTPUT}`)
