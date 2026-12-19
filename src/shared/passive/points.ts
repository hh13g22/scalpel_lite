import excluded from './excluded-nodes.json'

/** Bonus passive points the PoE2 1.0 campaign gives (12 rewards x 2). */
export const CAMPAIGN_POINTS = 24

const NOT_REGULAR = new Set<number>(excluded.ids)

export interface PointCheck {
  level: number
  /** Regular tree nodes plus the bigger weapon set: what poe.ninja calls "passives". */
  used: number
  /** One point per level after the first, plus the campaign's points. */
  expected: number
  /** Nodes on the bigger weapon set; the campaign allows up to CAMPAIGN_POINTS. */
  weaponSet: number
}

/** A Path of Building code (as poe.ninja's character page shows it) back to its XML,
 *  or null when the text isn't one. */
export async function decodePobCode(code: string): Promise<string | null> {
  const b64 = code.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/')
  if (!b64 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return null
  try {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const body = new Response(bytes).body
    if (!body) return null
    return await new Response(body.pipeThrough(new DecompressionStream('deflate'))).text()
  } catch {
    return null
  }
}

const ids = (list: string | undefined): number[] => (list ?? '').split(',').filter(Boolean).map(Number)

/** Point totals of the build's active tree, or null when the XML has no level or tree. */
export function checkPoints(xml: string): PointCheck | null {
  const level = Number(xml.match(/<Build\b[^>]*\blevel="(\d+)"/)?.[1])
  const specs = [...xml.matchAll(/<Spec\b[^>]*>[\s\S]*?(?:<\/Spec>|$)/g)].map((m) => m[0])
  const active = Number(xml.match(/<Tree\b[^>]*\bactiveSpec="(\d+)"/)?.[1] ?? 1)
  const spec = specs[active - 1] ?? specs[0]
  if (!level || !spec) return null
  const set1 = ids(spec.match(/<WeaponSet1\b[^>]*\bnodes="([^"]*)"/)?.[1])
  const set2 = ids(spec.match(/<WeaponSet2\b[^>]*\bnodes="([^"]*)"/)?.[1])
  const onSets = new Set([...set1, ...set2])
  const regular = ids(spec.match(/^<Spec\b[^>]*\bnodes="([^"]*)"/)?.[1]).filter(
    (id) => !NOT_REGULAR.has(id) && !onSets.has(id),
  ).length
  const weaponSet = Math.max(set1.length, set2.length)
  return { level, used: regular + weaponSet, expected: level - 1 + CAMPAIGN_POINTS, weaponSet }
}
