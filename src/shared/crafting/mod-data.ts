// Ported from LazyPoe2 (GPL-3.0, github.com/andyanthoine/LazyPoe2).
// The crafting data bundled with this build (see scripts/sync-craft-data.mjs). No runtime
// download: a game patch means re-running the sync script and rebuilding.
import bundled from '../data/crafting/mod-data.json'
import type { ModData } from './possible-mods'

export type StampedModData = ModData & { schema?: number; version: string; generatedAt: string }

export const modData = bundled as unknown as StampedModData
