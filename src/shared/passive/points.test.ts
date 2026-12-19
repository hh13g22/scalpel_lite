import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import sample from './level100-spec.fixture.json'
import excluded from './excluded-nodes.json'
import { checkPoints, decodePobCode } from './points'

const ASC = excluded.ids[10]
const code = (xml: string): string => deflateSync(xml).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
const build = (level: number, nodes: number[], s1: number[] = [], s2: number[] = []): string =>
  `<PathOfBuilding2><Build level="${level}" className="Monk"/><Tree><Spec nodes="${nodes.join(',')}">` +
  `<WeaponSet1 nodes="${s1.join(',')}"/><WeaponSet2 nodes="${s2.join(',')}"/></Spec></Tree></PathOfBuilding2>`
const range = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + i)

describe('decodePobCode', () => {
  it('inflates a URL-safe base64 Path of Building code, ignoring spaces', async () => {
    expect(await decodePobCode(` ${code('<a/>')}\n`)).toBe('<a/>')
  })
  it('returns null for text that is not a code', async () => {
    expect(await decodePobCode('hello there')).toBeNull()
  })
})

describe('checkPoints', () => {
  it('counts regular nodes plus the bigger weapon set, leaving out ascendancy and starts', () => {
    // 30 regular + 1 ascendancy + weapon sets of 4 and 2 at level 10: 9 + 24 = 33 expected.
    const s1 = range(9001, 4)
    const s2 = range(9101, 2)
    const r = checkPoints(build(10, [...range(5001, 30), ASC, ...s1, ...s2], s1, s2))
    expect(r).toEqual({ level: 10, used: 34, expected: 33, weaponSet: 4 })
  })

  it('reads a real level 100 character as 124 used of 123 expected', () => {
    const ids = (s: string) => s.split(',').map(Number)
    const r = checkPoints(build(100, ids(sample.nodes), ids(sample.s1), ids(sample.s2)))
    expect(r).toEqual({ level: 100, used: 124, expected: 123, weaponSet: 24 })
  })

  it('returns null without a level or a tree', () => {
    expect(checkPoints('<PathOfBuilding2/>')).toBeNull()
  })
})
