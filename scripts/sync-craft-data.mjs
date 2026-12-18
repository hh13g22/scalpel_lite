// Copies LazyPoe2's generated crafting data (RePoE PoE2 export + poe2db spawn weights) into
// src/shared/data/crafting/mod-data.json, keeping only what the Craft view reads.
// Data from LazyPoe2 (GPL-3.0, github.com/andyanthoine/LazyPoe2).
//
// Usage: node scripts/sync-craft-data.mjs           (from ../LazyPoe2 next to this repo)
//        node scripts/sync-craft-data.mjs --remote  (from LazyPoe2's GitHub)
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const LOCAL = join(root, '..', 'LazyPoe2', 'src', 'data', 'mod-data.json')
const REMOTE = 'https://raw.githubusercontent.com/andyanthoine/LazyPoe2/main/src/data/mod-data.json'
const OUTPUT = join(root, 'src', 'shared', 'data', 'crafting', 'mod-data.json')
const KEEP = ['schema', 'source', 'version', 'generatedAt', 'bases', 'mods', 'corruptions', 'desecrated',
  'bloodforged', 'essences', 'omens', 'icons', 'weights']

const text = process.argv.includes('--remote')
  ? await fetch(REMOTE).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return r.text()
    })
  : await readFile(LOCAL, 'utf8')
const data = JSON.parse(text)
for (const key of ['bases', 'mods', 'essences', 'weights']) if (!data[key]) throw new Error(`mod data has no ${key}`)
const trimmed = Object.fromEntries(KEEP.filter((k) => k in data).map((k) => [k, data[k]]))
await writeFile(OUTPUT, `${JSON.stringify(trimmed)}\n`)
console.log(`Wrote ${data.version} (${data.generatedAt}) -> ${OUTPUT}`)
