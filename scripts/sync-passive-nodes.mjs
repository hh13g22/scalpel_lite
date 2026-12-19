// Writes the PoE2 passive nodes that are NOT regular passive points (ascendancy nodes and
// class starts) to src/shared/passive/excluded-nodes.json, for the Campaign Points
// code check. Tree data from Path of Building PoE2 (MIT, github.com/PathOfBuildingCommunity).
//
// Usage: node scripts/sync-passive-nodes.mjs [treeVersion]   (default 1_0)
import { writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const version = process.argv[2] ?? '1_0'
const url = `https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/TreeData/${version}/tree.json`
const output = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'shared', 'passive', 'excluded-nodes.json')

const res = await fetch(url)
if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
const { nodes } = await res.json()
const ids = Object.entries(nodes)
  .filter(([, n]) => n.ascendancyName || n.isAscendancyStart || n.classesStart)
  .map(([id]) => Number(id))
  .sort((a, b) => a - b)
if (ids.length < 100) throw new Error(`only ${ids.length} excluded nodes: tree format changed?`)
await writeFile(output, `${JSON.stringify({ treeVersion: version, ids })}\n`)
console.log(`Wrote ${ids.length} excluded nodes for tree ${version} -> ${output}`)
