// Pure trade-query construction, split out of trade.ts: the per-game API
// dialect, stat-filter helpers and buildTradeQuery. No network or rate-limit
// state lives here; trade.ts re-exports the public names, so importers are unchanged.
import { CHART_ZONES } from '@shared/data/trade/charts'
import { MERCENARY_WARRANT_BUILDS, MERCENARY_WARRANT_DISCRIMINATOR } from '@shared/data/trade/mercenary-warrants'
import { SCRYING_ORB_AREAS, SCRYING_ORB_DISCRIMINATOR } from '@shared/data/trade/scrying-orbs'
import { TRANSFIGURED_GEM_DISC } from '@shared/data/trade/transfigured-gems'
import { vaalGemType } from '@shared/data/trade/vaal-gems'
import { isClusterJewel, isSkillGem, splitRuneTier } from '@shared/poe-item'
import { recordMainBreadcrumb } from '../diagnostics'
import { getPoeVersion } from '../game-state'
import { getUniquesByBase } from './prices'
import { ITEM_CLASS_TO_CATEGORY as _ITEM_CLASS_TO_CATEGORY, matchModToStat } from './stat-matcher'
import { getStatEntries } from './stat-matcher/stats-cache'
import type { StatFilter } from './trade'

/** Trade pseudo id for "# Enchant Modifiers" — used to NOT-filter enchanted BPs. */
export function resolveEnchantModsPseudoId(): string | null {
  const hit = getStatEntries().find((e) => e.id.startsWith('pseudo.') && /Enchant Modifiers/i.test(e.text))
  return hit?.id ?? null
}

// The PoE2 trade API diverges from PoE1 in a handful of small ways -- filter
// group names, baseline-currency option values, etc. Rather than sprinkling
// `poeVersion === 2 ?` ternaries through the query builders, collect every
// version-specific knob here. When PoE2 grows additional overrides (new filter
// groups, PoE2-only fields, different item-class routing), extend this table
// instead of adding more branches at call sites.

interface TradeDialect {
  /** Filter group name for defensive stats (AR/EV/ES/ward/block). PoE2 merges
   *  these with weapon DPS into one group; PoE1 keeps them separate. */
  defenceFilterGroup: 'armour_filters' | 'equipment_filters'
  /** Filter group name for weapon DPS stats (pdps/edps/aps/crit). */
  weaponFilterGroup: 'weapon_filters' | 'equipment_filters'
  /** The "baseline or divine" option value -- chaos_divine (PoE1) or
   *  exalted_divine (PoE2). Sent as-is to the API. */
  priceDivinePair: 'chaos_divine' | 'exalted_divine'
  /** The client-side "equivalent" option. Not a valid API value; when selected
   *  we omit the price filter entirely and the consumer does the math locally. */
  priceEquivalent: 'chaos_equivalent' | 'exalted_equivalent'
  /** Calculated pseudo ids this game's trade API does NOT support as native
   *  `pseudo.*` stat ids and must instead be sent as Weighted Sum (`weight`)
   *  groups over their contributing real stat ids. PoE1 supports all of them
   *  (empty set); PoE2 supports the totals (resistances, life, mana) but not
   *  added-elemental-damage, so only those ids live here. Remove ids as GGG
   *  adds support. */
  weightedPseudoIds: ReadonlySet<string>
}

// Calculated pseudos that PoE2's /api/trade2 rejects as native `pseudo.*` stat
// ids (it 400s on them). Sent as Weighted Sum groups instead. Everything else we
// compute (total resistances, life, mana) IS a valid PoE2 pseudo id and stays on
// the native path. PoE1 supports all of them, so its set is empty.
const POE2_WEIGHTED_PSEUDO_IDS: ReadonlySet<string> = new Set([
  'pseudo.pseudo_adds_elemental_damage',
  'pseudo.pseudo_adds_elemental_damage_to_attacks',
  'pseudo.pseudo_adds_elemental_damage_to_spells',
  // Custom (non-GGG) summary pseudos: sum of the four "Gain #% of Damage as Extra
  // <element>" affixes. Sent as Weighted Sum groups over the real explicit stat ids.
  'pseudo.pseudo_damage_as_extra_elemental',
  'pseudo.pseudo_damage_as_extra_elemental_chaos',
])

export const TRADE_DIALECTS: Record<1 | 2, TradeDialect> = {
  1: {
    defenceFilterGroup: 'armour_filters',
    weaponFilterGroup: 'weapon_filters',
    priceDivinePair: 'chaos_divine',
    priceEquivalent: 'chaos_equivalent',
    weightedPseudoIds: new Set(),
  },
  2: {
    defenceFilterGroup: 'equipment_filters',
    weaponFilterGroup: 'equipment_filters',
    priceDivinePair: 'exalted_divine',
    priceEquivalent: 'exalted_equivalent',
    weightedPseudoIds: POE2_WEIGHTED_PSEUDO_IDS,
  },
}

/** Build a trade `{ min?, max? }` value object from a filter, dropping bounds
 *  that are null. */
function minMaxValue(f: { min: number | null; max: number | null }): { min?: number; max?: number } {
  return {
    ...(f.min != null ? { min: f.min } : {}),
    ...(f.max != null ? { max: f.max } : {}),
  }
}

/** True when this pseudo chip must be sent as a Weighted Sum group rather than a
 *  native `pseudo.*` id -- i.e. its id is unsupported by the current game's trade
 *  API. See TradeDialect.weightedPseudoIds. */
export function isWeightedPseudo(f: StatFilter, dialect: TradeDialect): boolean {
  return (
    f.type === 'pseudo' && dialect.weightedPseudoIds.has(f.id) && f.weightFilters != null && f.weightFilters.length > 0
  )
}

const ynToOption = (s: 'yes' | 'no'): 'true' | 'false' => (s === 'yes' ? 'true' : 'false')

export interface SearchTradeOptions {
  tradeStatus?: string
  tradePriceOption?: string
  listedTime?: string
  collapseListings?: boolean
  loggedIn?: boolean
}

export type TradeQueryItem = {
  name: string
  baseType: string
  itemClass: string
  rarity: string
  armour?: number
  evasion?: number
  energyShield?: number
  ward?: number
  block?: number
  vaalGem?: boolean
}

export interface BuiltTradeQuery {
  body: { query: Record<string, unknown>; sort: { price: 'asc' } }
  loginRequiredField: { loginRequiredPseudoIds?: string[]; loginRequiredMercenaryIds?: string[] }
}

/** Pure, synchronous query builder behind searchTrade. Stats must already be loaded. */
export function buildTradeQuery(
  item: TradeQueryItem,
  statFilters: StatFilter[],
  options: SearchTradeOptions = {},
): BuiltTradeQuery {
  const { tradeStatus = 'available', tradePriceOption, listedTime, collapseListings = true, loggedIn = true } = options
  const dialect = TRADE_DIALECTS[getPoeVersion()]
  const priceOption = tradePriceOption ?? dialect.priceDivinePair

  // Build query - div cards always use 'available' (most listings aren't instant buyout)
  const isDivCard = item.itemClass === 'Divination Cards'
  const query: Record<string, unknown> = {
    status: { option: isDivCard ? 'available' : tradeStatus },
  }

  // Unid items hide rolled explicits, so the stat-filter loop below drops those
  // when the unid chip is on (implicits/enchants/runes that stay visible still
  // flow through). Computed up here too because an unidentified unique must skip
  // the name search (see the Unique branch).
  const unidEnabled = statFilters.some((f) => f.id === 'misc.identified' && f.enabled)

  // For uniques, search by name + base type
  // Strip "Foulborn " prefix from the trade search name
  if (item.rarity === 'Unique' && item.itemClass === 'Maps') {
    // Unique maps: search by name only (type "Map" doesn't work with name).
    // An unid unique map has name == baseType, which the trade API rejects as
    // an unknown name, and map bases are not valid query.type values either
    // (#470). Legacy clipboards named the base (e.g. "Machinarium Map"), which
    // the uniques-by-base data resolves to the real unique name --
    // Replica/Infused variants never drop unidentified (Heist curios and
    // vendor recipes produce identified items), so prefer the droppable
    // candidate on shared bases. (lookupBestUniquePrice in prices.ts picks by
    // highest chaos value instead - different goal: price estimate there, a
    // name the trade API accepts here.)
    if (unidEnabled && item.name === item.baseType) {
      const candidates = getUniquesByBase()[item.baseType] ?? []
      const droppable = candidates.filter((n) => !/^(?:Replica|Infused)\s/.test(n))
      const resolved = droppable[0] ?? candidates[0]
      if (resolved) {
        query.name = resolved
      } else {
        // Post-atlas-rework clients print every map base as the generic
        // "Map (Tier N)" -- the base no longer says WHICH unique map dropped,
        // so there is no name to resolve. Search the generic Map type at
        // unique rarity with the tier pinned; the unid chip's identified:false
        // (added with the other misc filters below) narrows the comps to
        // unidentified listings, the market these actually sell on.
        const unidTierMatch = item.baseType.match(/\(Tier (\d+)\)/)
        query.type = { option: 'Map', discriminator: 'map' }
        query.filters = {
          type_filters: { filters: { rarity: { option: 'unique' } } },
          ...(unidTierMatch
            ? {
                map_filters: {
                  filters: { map_tier: { min: parseInt(unidTierMatch[1], 10), max: parseInt(unidTierMatch[1], 10) } },
                },
              }
            : {}),
        }
      }
    } else {
      query.name = item.name
    }
  } else if (item.rarity === 'Unique' && item.itemClass === 'Stackable Currency') {
    // Captured beasts: a beast IS its own base, so the trade listing's typeLine is
    // the beast name and the name field is empty. Setting query.name would AND-filter
    // every listing out. Match APT's behavior and search by type only.
    query.type = item.baseType
  } else if (item.rarity === 'Unique' && unidEnabled && item.name === item.baseType) {
    // A genuinely-unknown unid unique has no name line in the clipboard, so the parser
    // sets name == baseType. Sending that as query.name searches for a unique literally
    // named e.g. "Heavy Belt" (no such unique) and returns 0 results. Search by base
    // type + rarity:unique instead, matching the trade site's own unid-unique search.
    // The name == baseType guard is load-bearing: when a user clicks a specific unique
    // in the UniquesForBase list, the synthetic is unidentified but its name IS the real
    // unique name (name != baseType), so it falls through to the by-name Unique branch.
    query.type = item.baseType
    query.filters = {
      ...((query.filters as Record<string, unknown>) ?? {}),
      type_filters: { filters: { rarity: { option: 'unique' } } },
    }
  } else if (item.rarity === 'Unique') {
    query.name = item.name.replace(/^Foulborn\s+/i, '')
    const runeChip = statFilters.find((f) => f.id === 'misc.rune_base')
    const { tier: runeTier, bare: runeBare } = splitRuneTier(item.baseType)
    if (runeTier && runeChip) {
      query.type = runeChip.enabled ? { option: item.baseType, discriminator: 'legacy' } : runeBare
    } else {
      query.type = item.baseType
    }
  } else if (item.itemClass === 'Maps') {
    // Maps: use "Map" type with discriminator, add tier + blight filters
    const isValdoMap = item.baseType === 'Valdo Map'
    const tierMatch = item.baseType.match(/\(Tier (\d+)\)/)
    const mapTier = tierMatch ? parseInt(tierMatch[1], 10) : null
    const isBlighted = /^Blighted /i.test(item.baseType)
    const isBlightRavaged = /^Blight-ravaged /i.test(item.baseType)
    query.type = isValdoMap ? 'Valdo Map' : { option: 'Map', discriminator: 'map' }
    const mapFilterObj: Record<string, unknown> = {}
    if (mapTier) mapFilterObj.map_tier = { min: mapTier, max: mapTier }
    if (isBlighted) mapFilterObj.map_blighted = { option: 'true' }
    if (isBlightRavaged) mapFilterObj.map_uberblighted = { option: 'true' }
    query.filters = {
      ...(isValdoMap ? {} : { type_filters: { filters: { rarity: { option: 'nonunique' } } } }),
      map_filters: { filters: mapFilterObj },
    }
  } else if (item.baseType === 'Scrying Orb') {
    // Scrying Orbs are Stackable Currency but each is bound to a map area, so
    // they price per area, not as a fungible stack (#513). The bare type covers
    // every area; the map-area chip below narrows it to the discriminator form.
    // Skipping the generic branch also keeps its `rarity: nonunique` type filter
    // off a currency-frame item.
    query.type = item.baseType
  } else if (item.itemClass === 'Divination Cards') {
    query.type = item.baseType
  } else if (isSkillGem(item)) {
    query.type = buildGemTypeField(item.baseType, item.vaalGem)
  } else {
    // Non-uniques: search by item class, not base type. The implicit covers the base.
    // Cluster jewels narrow to the cluster subcategory (jewel.cluster) so the
    // results don't bleed into abyss/timeless/regular jewels which are priced
    // very differently and would dilute the comparison.
    const classCategory = isClusterJewel(item) ? 'jewel.cluster' : _ITEM_CLASS_TO_CATEGORY[item.itemClass]
    const typeFilters: Record<string, unknown> = {
      rarity: { option: 'nonunique' },
    }
    if (classCategory) {
      typeFilters.category = { option: classCategory }
    }
    query.filters = {
      type_filters: { filters: typeFilters },
    }
    if (!classCategory) {
      query.type = item.baseType
    }
  }

  // Add armour filters from defence-type stat filters
  const defenceFilters = statFilters.filter((f) => f.type === 'defence' && f.enabled)
  if (defenceFilters.length > 0) {
    const armourFilters: Record<string, { min?: number; max?: number }> = {}
    const idMap: Record<string, string> = {
      'defence.armour': 'ar',
      'defence.evasion': 'ev',
      'defence.energy_shield': 'es',
      'defence.ward': 'ward',
      'defence.block': 'block',
      'defence.base_percentile': 'base_defence_percentile',
    }
    for (const f of defenceFilters) {
      const key = idMap[f.id]
      if (key) armourFilters[key] = minMaxValue(f)
    }
    const existing = (query.filters as Record<string, unknown>) ?? {}
    const existingGroup = (existing[dialect.defenceFilterGroup] as { filters?: Record<string, unknown> } | undefined)
      ?.filters
    query.filters = {
      ...existing,
      [dialect.defenceFilterGroup]: { disabled: false, filters: { ...(existingGroup ?? {}), ...armourFilters } },
    }
  }

  // Add weapon DPS filters
  const weaponDpsFilters = statFilters.filter((f) => f.type === 'weapon' && f.enabled)
  if (weaponDpsFilters.length > 0) {
    const weaponQuery: Record<string, { min?: number; max?: number }> = {}
    const idMap: Record<string, string> = {
      'weapon.pdps': 'pdps',
      'weapon.edps': 'edps',
      'weapon.cdps': 'cdps',
      'weapon.dps': 'dps',
      'weapon.aps': 'aps',
      'weapon.crit': 'crit',
      'weapon.damage': 'damage',
    }
    for (const f of weaponDpsFilters) {
      const key = idMap[f.id]
      if (key) weaponQuery[key] = minMaxValue(f)
    }
    const existing = (query.filters as Record<string, unknown>) ?? {}
    const existingGroup = (existing[dialect.weaponFilterGroup] as { filters?: Record<string, unknown> } | undefined)
      ?.filters
    query.filters = {
      ...existing,
      [dialect.weaponFilterGroup]: { disabled: false, filters: { ...(existingGroup ?? {}), ...weaponQuery } },
    }
  }

  // Add socket filters
  const socketFilters = statFilters.filter((f) => (f.type === 'socket' || f.id === 'socket.white_sockets') && f.enabled)
  if (socketFilters.length > 0) {
    const socketQuery: Record<string, Record<string, number>> = {}
    // PoE2's rune_sockets filter lives under equipment_filters (same group as AR/EV/ES).
    const runeSocketRange: { min?: number; max?: number } = {}
    for (const f of socketFilters) {
      if (f.id === 'socket.white_sockets') {
        // White sockets: value = white count, min = total sockets
        socketQuery.sockets = { w: f.value as number, min: f.min as number }
      } else if (f.id === 'socket.sockets') {
        // Generic socket filter
        const socketsFilter: Record<string, number> = {}
        if (f.min != null) socketsFilter.min = f.min
        if (f.max != null) socketsFilter.max = f.max
        socketQuery.sockets = socketsFilter
      } else if (f.id === 'socket.links') {
        socketQuery.links = minMaxValue(f)
      } else if (f.id === 'socket.rune_sockets') {
        if (f.min != null) runeSocketRange.min = f.min
        if (f.max != null) runeSocketRange.max = f.max
      }
    }
    const existing = (query.filters as Record<string, unknown>) ?? {}
    if (Object.keys(socketQuery).length > 0) {
      query.filters = { ...existing, socket_filters: { filters: socketQuery } }
    }
    if (Object.keys(runeSocketRange).length > 0) {
      const filtersObj = (query.filters as Record<string, unknown>) ?? existing
      const group = (filtersObj[dialect.defenceFilterGroup] as { filters?: Record<string, unknown> } | undefined)
        ?.filters
      query.filters = {
        ...filtersObj,
        [dialect.defenceFilterGroup]: {
          disabled: false,
          filters: { ...(group ?? {}), rune_sockets: runeSocketRange },
        },
      }
    }
  }

  // Add heist filters (wings revealed / job levels)
  const heistFilters = statFilters.filter((f) => f.type === 'heist' && f.enabled)
  if (heistFilters.length > 0) {
    const heistQuery: Record<string, { min?: number; max?: number }> = {}
    for (const f of heistFilters) {
      // Map filter IDs like "heist.heist_engineering" -> trade query key "heist_engineering"
      const key = f.id.replace('heist.', '')
      heistQuery[key] = minMaxValue(f)
    }
    const existing = (query.filters as Record<string, unknown>) ?? {}
    query.filters = { ...existing, heist_filters: { disabled: false, filters: heistQuery } }
  }

  // Add base type filter if enabled. For maps, the generic "Map" base isn't valid as a
  // plain string on the trade API -- it needs the discriminator form. Specific map names
  // (e.g. "Strand Map", "Nightmare Map") work as plain strings.
  const baseTypeFilter = statFilters.find((f) => f.id === 'misc.basetype' && f.enabled)
  if (baseTypeFilter) {
    if (item.itemClass === 'Maps' && baseTypeFilter.text === 'Map') {
      query.type = { option: 'Map', discriminator: 'map' }
    } else {
      // The basetype chip carries the bare base; the rune chip composes the
      // "Runeforged"/"Runemastered" prefix back on. Rune is a refinement of the
      // pinned base -- it only takes effect while the basetype chip is on (the
      // trade API has no generic "all runeforged" filter to fall back to).
      const runeChip = statFilters.find((f) => f.id === 'misc.rune_base' && f.enabled)
      query.type = runeChip ? `${runeChip.text} ${baseTypeFilter.text}` : baseTypeFilter.text
    }
  }

  // Charts: a zone is its own trade type, expressed as a discriminator pair
  // ({option: "SeaPillars", discriminator: "chart_coral_forest"}). This has to
  // run AFTER the base-type block -- that block sets query.type to the plain
  // "Coral Forest Chart" string, which would drop the zone. Same shape as the
  // map and rune-base discriminator handling above.
  const chartZoneFilter = statFilters.find((f) => f.id === 'misc.chart_zone' && f.enabled)
  const chartZoneEntry = chartZoneFilter ? CHART_ZONES[chartZoneFilter.text] : undefined
  if (chartZoneEntry) {
    query.type = { option: chartZoneEntry.option, discriminator: chartZoneEntry.discriminator }
  }

  // Scrying Orbs: same deal, one trade type per bound map area. The API rejects
  // the displayed "Scrying Orb (Dunes)" text as a base type -- only the opaque
  // option id paired with the scrying_orb discriminator works. Runs after the
  // base-type block for the same reason the chart one does.
  const scryingAreaFilter = statFilters.find((f) => f.id === 'misc.scrying_area' && f.enabled)
  const scryingAreaOption = scryingAreaFilter ? SCRYING_ORB_AREAS[scryingAreaFilter.text] : undefined
  if (scryingAreaOption) {
    query.type = { option: scryingAreaOption, discriminator: SCRYING_ORB_DISCRIMINATOR }
  }

  // Mercenary Warrants: one trade type per mercenary build, "Infamous" variants
  // included. Without this the search is the bare "Mercenary Warrant" type, which
  // matches every build in the league and prices a Cardinal against the cheapest
  // Striker. Runs after the base-type block for the same reason the two above do.
  const mercenaryBuildFilter = statFilters.find((f) => f.id === 'misc.mercenary_build' && f.enabled)
  const mercenaryBuildOption = mercenaryBuildFilter ? MERCENARY_WARRANT_BUILDS[mercenaryBuildFilter.text] : undefined
  if (mercenaryBuildOption) {
    query.type = { option: mercenaryBuildOption, discriminator: MERCENARY_WARRANT_DISCRIMINATOR }
  }

  // Add misc filters (quality, ilvl, corrupted, mirrored)
  const miscFiltersAll = statFilters.filter(
    (f) =>
      ((f.type === 'misc' || f.type === 'gem' || f.type === 'currency') && f.id !== 'misc.basetype') ||
      f.id === 'misc.memory_level' ||
      f.id === 'misc.area_level',
  )
  const miscQuery: Record<string, unknown> = {}
  for (const f of miscFiltersAll) {
    if (f.id === 'misc.quality' && f.enabled && getPoeVersion() === 1) miscQuery.quality = minMaxValue(f)
    if (f.id === 'misc.ilvl' && f.enabled && getPoeVersion() === 1) miscQuery.ilvl = minMaxValue(f)
    if (f.id === 'misc.unidentified_tier' && f.enabled) miscQuery.unidentified_tier = minMaxValue(f)
    if (f.id === 'misc.gem_level' && f.enabled) miscQuery.gem_level = minMaxValue(f)
    if (f.id === 'misc.gem_sockets' && f.enabled) miscQuery.gem_sockets = minMaxValue(f)
    if (f.id === 'misc.gem_transfigured') miscQuery.gem_transfigured = { option: f.enabled ? 'true' : 'false' }
    if (f.id === 'misc.corrupted' && (f.chipState === 'yes' || f.chipState === 'no'))
      miscQuery.corrupted = { option: ynToOption(f.chipState) }
    if (f.id === 'misc.twice_corrupted' && (f.chipState === 'yes' || f.chipState === 'no'))
      miscQuery.twice_corrupted = { option: ynToOption(f.chipState) }
    if (f.id === 'misc.mirrored' && (f.chipState === 'yes' || f.chipState === 'no'))
      miscQuery.mirrored = { option: ynToOption(f.chipState) }
    if (f.id === 'misc.vestigial' && (f.chipState === 'yes' || f.chipState === 'no'))
      miscQuery.vestigial = { option: ynToOption(f.chipState) }
    if (f.id === 'misc.foulborn' && (f.chipState === 'yes' || f.chipState === 'no'))
      miscQuery.mutated = { option: ynToOption(f.chipState) }
    // Veiled lines are hidden on unidentified items, so an unid search drops the filter.
    if (f.id === 'misc.veiled' && !unidEnabled && (f.chipState === 'yes' || f.chipState === 'no'))
      miscQuery.veiled = { option: ynToOption(f.chipState) }
    if (f.id === 'misc.sanctified' && (f.chipState === 'yes' || f.chipState === 'no'))
      miscQuery.sanctified = { option: ynToOption(f.chipState) }
    if (f.id === 'misc.identified') miscQuery.identified = { option: f.enabled ? 'false' : 'true' }
    if (f.id === 'misc.memory_level' && f.enabled) miscQuery.memory_level = minMaxValue(f)
    if (f.id === 'misc.area_level' && f.enabled) miscQuery.area_level = minMaxValue(f)
    if (f.id === 'misc.stored_experience' && f.enabled) miscQuery.stored_experience = minMaxValue(f)
    // Allflame intangibility (#588). Ships as a cap, so the search keeps listings with no
    // Intangibility property at all -- those are the uncrafted copies, the best ones.
    if (f.id === 'misc.intangibility' && f.enabled) miscQuery.intangibility = minMaxValue(f)
    // Influence filters (misc_filters for traditional influences)
    if (f.id.startsWith('misc.influence_') && f.enabled) {
      const influenceKeyMap: Record<string, string> = {
        'misc.influence_elder': 'elder_item',
        'misc.influence_shaper': 'shaper_item',
        'misc.influence_crusader': 'crusader_item',
        'misc.influence_redeemer': 'redeemer_item',
        'misc.influence_hunter': 'hunter_item',
        'misc.influence_warlord': 'warlord_item',
      }
      const key = influenceKeyMap[f.id]
      if (key) miscQuery[key] = { option: 'true' }
      // Searing Exarch and Eater of Worlds use misc_filters too
      if (f.id === 'misc.influence_searing_exarch') miscQuery.searing_item = { option: 'true' }
      if (f.id === 'misc.influence_eater_of_worlds') miscQuery.tangled_item = { option: 'true' }
    }
  }
  const fracturedFilter = miscFiltersAll.find((f) => f.id === 'misc.fractured')
  if (fracturedFilter?.chipState === 'yes' || fracturedFilter?.chipState === 'no') {
    miscQuery.fractured_item = { option: ynToOption(fracturedFilter.chipState) }
  }
  if (Object.keys(miscQuery).length > 0) {
    const existing = (query.filters as Record<string, unknown>) ?? {}
    query.filters = { ...existing, misc_filters: { filters: miscQuery } }
  }

  // Add map property filters (only real map_filter keys, skip display-only ones)
  const validMapKeys = new Set([
    'map_iiq',
    'map_iir',
    'map_packsize',
    'map_completion_reward',
    // PoE1 chart property filters
    'chart_shape',
    // PoE2 waystone property filters
    'map_tier',
    'map_revives',
    'map_bonus',
    'map_gold',
    'map_magic_monsters',
    'map_rare_monsters',
  ])
  const mapPropFilters = statFilters.filter(
    (f) => f.type === 'map' && f.enabled && validMapKeys.has(f.id.replace('map.', '')),
  )
  if (mapPropFilters.length > 0) {
    const mapQuery: Record<string, unknown> = {}
    for (const f of mapPropFilters) {
      const key = f.id.replace('map.', '')
      if ((key === 'map_completion_reward' || key === 'chart_shape') && f.option) {
        mapQuery[key] = { option: f.option }
      } else {
        mapQuery[key] = minMaxValue(f)
      }
    }
    const existing = (query.filters as Record<string, unknown>) ?? {}
    const existingMapFilters =
      ((existing.map_filters as Record<string, unknown>)?.filters as Record<string, unknown>) ?? {}
    query.filters = { ...existing, map_filters: { filters: { ...existingMapFilters, ...mapQuery } } }
  }

  // Override rarity in type_filters if the rarity chip is enabled
  const rarityFilter = statFilters.find((f) => f.id === 'misc.rarity' && f.enabled)
  if (rarityFilter) {
    const existing = (query.filters as Record<string, unknown>) ?? {}
    const existingTypeFilters =
      ((existing.type_filters as Record<string, unknown>)?.filters as Record<string, unknown>) ?? {}
    query.filters = {
      ...existing,
      type_filters: { filters: { ...existingTypeFilters, rarity: { option: rarityFilter.text.toLowerCase() } } },
    }
  }

  // PoE2 indexes item level AND quality under type_filters, not misc_filters (which it
  // silently ignores), so those chips must be routed there for PoE2 (#436). PoE1 keeps
  // them in misc_filters above.
  if (getPoeVersion() === 2) {
    const typeFilterExtras: Record<string, unknown> = {}
    const ilvlFilter = statFilters.find((f) => f.id === 'misc.ilvl' && f.enabled)
    if (ilvlFilter) typeFilterExtras.ilvl = minMaxValue(ilvlFilter)
    const qualityFilter = statFilters.find((f) => f.id === 'misc.quality' && f.enabled)
    if (qualityFilter) typeFilterExtras.quality = minMaxValue(qualityFilter)
    if (Object.keys(typeFilterExtras).length > 0) {
      const existing = (query.filters as Record<string, unknown>) ?? {}
      const existingTypeFilters =
        ((existing.type_filters as Record<string, unknown>)?.filters as Record<string, unknown>) ?? {}
      query.filters = {
        ...existing,
        type_filters: { filters: { ...existingTypeFilters, ...typeFilterExtras } },
      }
    }
  }

  // Level Requirement row (#570). Both games index this under req_filters -- unlike
  // ilvl there is no per-game split, so no version gate. It must not be folded into
  // miscQuery above: misc_filters has no `lvl` key, so the cap would be accepted and
  // silently dropped.
  const reqLevelFilter = statFilters.find((f) => f.id === 'misc.req_level' && f.enabled)
  if (reqLevelFilter) {
    const existing = (query.filters as Record<string, unknown>) ?? {}
    const existingReqFilters =
      ((existing.req_filters as Record<string, unknown>)?.filters as Record<string, unknown>) ?? {}
    query.filters = {
      ...existing,
      req_filters: { filters: { ...existingReqFilters, lvl: minMaxValue(reqLevelFilter) } },
    }
  }

  // Add stat filters (exclude non-stat types, but include pseudo filters from misc chips)
  const miscPseudoIds = new Set([
    'pseudo.pseudo_number_of_empty_prefix_mods',
    'pseudo.pseudo_number_of_empty_suffix_mods',
    'pseudo.pseudo_number_of_affix_mods',
  ])
  // Map pseudo stats (More Threads, etc.) go through stat filters too
  const mapPseudoIds = new Set([
    'pseudo.pseudo_map_more_scarab_drops',
    'pseudo.pseudo_map_more_currency_drops',
    'pseudo.pseudo_map_more_map_drops',
    'pseudo.pseudo_map_more_card_drops',
  ])
  // Unid items hide rolled explicits/crafted/pseudos, so those must not enter the
  // query when the unid chip is on. Mods that remain visible on unid items still
  // match trade listings: enchants/imbues/runes, and implicits — including every
  // map-category implicit (Elder/Shaper influence, guardian "occupied by …", and
  // Conqueror citadel lines like Al-Hezmin/Baran/Veritania/Drox).
  // `unidEnabled` is computed once near the top.
  const survivesUnid = (f: StatFilter): boolean =>
    f.type === 'enchant' || f.type === 'imbued' || f.type === 'rune' || f.type === 'implicit'
  const enabledFilters = statFilters.filter(
    (f) =>
      f.enabled &&
      f.type !== 'timeless' &&
      f.type !== 'mageblood-dup' &&
      f.type !== 'mageblood-legacy' &&
      f.id !== 'misc.memory_level' &&
      f.id !== 'misc.area_level' &&
      f.id !== 'socket.white_sockets' &&
      (!['defence', 'weapon', 'socket', 'misc', 'gem', 'map', 'heist', 'currency', 'ultimatum'].includes(f.type) ||
        miscPseudoIds.has(f.id) ||
        mapPseudoIds.has(f.id)) &&
      (!unidEnabled || survivesUnid(f)),
  )
  // A few calculated pseudos (added elemental damage on PoE2) aren't valid native
  // `pseudo.*` ids on their trade API and 400 if sent, so we emit a Weighted Sum
  // group over the contributing real stat ids instead. Natively-supported pseudos
  // (resistances, life, mana) and all PoE1 pseudos stay in the `and` group as
  // native ids. dialect.weightedPseudoIds names the ids that need this routing.
  const weightPseudoFilters = enabledFilters.filter((f) => isWeightedPseudo(f, dialect))

  // Mercenary Warrant kit. A support only means anything scoped to the skill it
  // sits on, and trade expresses that as a `mercenary` stat group whose head is
  // the skill: probed, Bladefall + Brutality + Increased AoE returned 2632 as
  // flat `and` filters (the supports could sit on any skill) versus 979 as one
  // group, and hanging Bladefall's supports off Frost Shield returned 0.
  //
  // One group per skill that has an enabled support; a group also needs its skill
  // even when the user unticked that row, since a support-only group matches
  // everything. Skills with no enabled support stay flat -- a one-filter group and
  // a flat filter return the same count (5395 vs 5396), and groups are what the
  // complexity budget charges for.
  const mercenaryFilters = enabledFilters.filter((f) => f.type === 'mercenary')
  const mercenarySupports = mercenaryFilters.filter((f) => f.mercenarySkillId)
  // Anonymous queries fit exactly one stat group: six groups, or even one group
  // alongside a populated `and` group, come back "Query is too complex ... Logging
  // in will increase this limit". Rather than drop the supports, degrade to the
  // unscoped flat filters (a superset of the scoped search, still narrowing) and
  // report the row ids so the UI can offer a login for real scoping.
  const scopeSupports = loggedIn && mercenarySupports.length > 0
  const mercenaryGroups = scopeSupports
    ? [...new Set(mercenarySupports.map((f) => f.mercenarySkillId!))].map((skillId) => ({
        type: 'mercenary',
        filters: [
          { id: skillId },
          ...mercenarySupports.filter((f) => f.mercenarySkillId === skillId).map((f) => ({ id: f.id })),
        ],
      }))
    : []
  const groupedMercenaryIds = new Set(mercenaryGroups.flatMap((g) => g.filters.map((f) => f.id)))
  const loginRequiredMercenaryIds = loggedIn ? [] : mercenarySupports.map((f) => f.id)

  const andFilters = enabledFilters.filter(
    (f) =>
      !weightPseudoFilters.includes(f) &&
      // A skill that heads a group must not also ride in the `and` group: it is
      // already constrained there, and every extra filter costs complexity.
      !(f.type === 'mercenary' && groupedMercenaryIds.has(f.id)),
  )

  // The trade API rejects weighted searches for anonymous users ("too complex,
  // log in"), so emit weight groups only when logged in. When not, the unsupported
  // pseudos are dropped (already excluded from andFilters) and we report their ids
  // so the UI can prompt a login on those rows rather than silently lose them.
  const loginRequiredPseudoIds = loggedIn ? [] : weightPseudoFilters.map((f) => f.id)
  // Spread into whichever TradeResult we return below; empty object when nothing
  // was dropped or degraded so the fields are absent.
  const loginRequiredField = {
    ...(loginRequiredPseudoIds.length > 0 ? { loginRequiredPseudoIds } : {}),
    ...(loginRequiredMercenaryIds.length > 0 ? { loginRequiredMercenaryIds } : {}),
  }

  const timelessFilters = unidEnabled ? [] : statFilters.filter((f) => f.enabled && f.type === 'timeless')

  const statGroups: Array<{
    type: string
    filters: Array<{ id: string; value?: Record<string, unknown>; disabled?: boolean }>
    value?: Record<string, unknown>
    disabled?: boolean
  }> = []

  if (andFilters.length > 0) {
    statGroups.push({
      type: 'and',
      filters: andFilters.map((f) => ({
        id: f.id,
        value: f.option ? { option: f.option } : minMaxValue(f),
      })),
    })
  }

  // One `mercenary` group per Mercenary Warrant skill carrying an enabled support
  // (empty unless logged in -- see scopeSupports above). Presence-only, so no
  // per-filter or per-group value: sending `value: {min: 1}` made the group match
  // every warrant instead of narrowing.
  statGroups.push(...mercenaryGroups)

  // One Weighted Sum group per pseudo that needs it. The trade2 weight group
  // lists each stat id as `{id, disabled:false}` and sums at the implicit weight
  // of 1; it does NOT accept a per-filter `value:{weight}` (that renders the saved
  // search blank). Skipped for anonymous users (see loginRequiredPseudoIds above).
  if (loggedIn) {
    for (const f of weightPseudoFilters) {
      statGroups.push({
        type: 'weight',
        disabled: false,
        filters: f.weightFilters!.map((w) => ({ id: w.id, disabled: false })),
        value: minMaxValue(f),
      })
    }
  }

  // Timeless jewel: "Any Leader" searches the seed across the leader family (count group);
  // the other chips search one leader, at the seed or at any seed (and group).
  const timelessAny = timelessFilters.find((f) => f.id === 'timeless-any')
  const timelessOne = timelessFilters.find((f) => f.id !== 'timeless-any')
  if (timelessAny?.timelessLeaders) {
    statGroups.push({
      type: 'count',
      filters: timelessAny.timelessLeaders.map((id) => ({
        id,
        value: { min: timelessAny.min, max: timelessAny.max },
      })),
      value: { min: 1 },
    })
  } else if (timelessOne) {
    statGroups.push({
      type: 'and',
      filters: (timelessOne.timelessLeaders ?? [timelessOne.id]).map((id) => ({ id, value: minMaxValue(timelessOne) })),
    })
  }

  // Mageblood: each Mage's Legacy is its own trade stat id (the specific Legacy is
  // baked into the id as an "|N" suffix; the trade index counts copies of that id).
  // The stat-matcher post-processor collapses same-Legacy duplicates to one chip per
  // distinct Legacy plus a synthetic Duplicates chip (duplicates = 4 - distinctCount).
  // Only the "easy" cases (every Legacy row still enabled, so distinct + duplicates ==
  // 4) get full count-group fidelity; anything else (a user-deselected Legacy row, or
  // an inconsistent duplicate count) degrades to present-only filters.
  // Legacy mods are explicit (hidden pre-ID), so an unidentified search must not leak
  // them -- zero them out under unid exactly like the timeless block above.
  const legacyChips = unidEnabled ? [] : statFilters.filter((f) => f.enabled && f.type === 'mageblood-legacy')
  const dupChip = unidEnabled ? undefined : statFilters.find((f) => f.enabled && f.type === 'mageblood-dup')
  if (legacyChips.length > 0) {
    const knownCount = legacyChips.length
    const dupCount = dupChip ? (dupChip.min ?? dupChip.value ?? 0) : 0
    // Easy case = every Legacy still enabled, so distinct + duplicates == 4. This
    // is strictly stronger than "<= 4", so it also guards against an inconsistent
    // chip set claiming more than 4 total Legacies.
    const isEasyCase = dupChip != null && dupCount > 0 && knownCount + dupCount === 4

    if (knownCount === 4 && dupCount === 0) {
      // All 4 Legacies distinct: each must appear at least once.
      statGroups.push({
        type: 'and',
        filters: legacyChips.map((f) => ({ id: f.id, value: { min: 1 } })),
      })
    } else if (knownCount === 1 && dupCount === 3) {
      // A single Legacy repeated 4 times: that Legacy must appear exactly 4 times.
      statGroups.push({
        type: 'and',
        filters: legacyChips.map((f) => ({ id: f.id, value: { min: 4 } })),
      })
    } else {
      // Hard cases and the 2+2 / 3+1 easy cases (which carry their exact-count
      // constraint in the count group below) both emit present-only filters.
      statGroups.push({
        type: 'and',
        filters: legacyChips.map((f) => ({ id: f.id })),
      })
    }

    if (isEasyCase && (knownCount === 2 || knownCount === 3)) {
      // 2 distinct + 2 duplicates: one Legacy has 3 copies, the other 1 (or 2+2) --
      // total count across both Legacy ids must reach 4.
      // 3 distinct + 1 duplicate: one Legacy has 2 copies, the other two have 1 each
      // -- total count across all three must reach 7.
      // Each Legacy is queried by its own suffixed id with a count bound (value:{min/
      // max}); this is EE2's proven buildMageBloodNotFilter form and matches the live
      // trade2 stat ids. The count-as-value semantics are inherited from EE2.
      const countValue = knownCount === 2 ? 4 : 7
      const perLegacyValues: Array<{ min?: number; max?: number }> =
        knownCount === 2 ? [{ min: 1 }, { min: 2 }, { min: 3 }] : [{ min: 1 }, { min: 2 }, { max: 2 }]
      statGroups.push({
        type: 'count',
        filters: legacyChips.flatMap((f) => perLegacyValues.map((v) => ({ id: f.id, value: { ...v } }))),
        value: { min: countValue },
      })
    }
  }

  // Inscribed Ultimatum filters. Each enabled chip carries the API-internal id
  // in its `option` field (resolved at chip-generation time in stat-matcher).
  const ultimatumChips = statFilters.filter((f) => f.type === 'ultimatum' && f.enabled)
  if (ultimatumChips.length > 0) {
    const ultiKeyMap: Record<string, string> = {
      'ultimatum.challenge': 'ultimatum_challenge',
      'ultimatum.reward': 'ultimatum_reward',
      'ultimatum.input': 'ultimatum_input',
      'ultimatum.output': 'ultimatum_output',
    }
    const ultimatumFilters: Record<string, { option: string }> = {}
    for (const f of ultimatumChips) {
      const key = ultiKeyMap[f.id]
      if (key && typeof f.option === 'string') ultimatumFilters[key] = { option: f.option }
    }
    if (Object.keys(ultimatumFilters).length > 0) {
      query.filters = {
        ...((query.filters as Record<string, unknown>) ?? {}),
        ultimatum_filters: { disabled: false, filters: ultimatumFilters },
      }
    }
  }

  // Plain originator (Zana memory) maps: NOT the Elder influence implicit so the comps
  // are other plain 16.5s, not the far pricier Elder Guardian copies (#556). Only reached
  // when the chip is present, which the producer does solely for non-Elder originator maps.
  // The catalog id is flattened (`implicit.stat_1792283443|2`) and must ship bare -- pairing
  // a `|N` id with value.option returns zero listings.
  const excludeElderChip = statFilters.find((f) => f.id === 'misc.exclude_elder')
  if (excludeElderChip?.enabled) {
    const elderStat = matchModToStat('Area is influenced by The Elder', false, 'implicit')
    if (elderStat) {
      statGroups.push({ type: 'not', filters: [{ id: elderStat.statId, value: {} }] })
    } else {
      recordMainBreadcrumb('trade: Exclude Elder enabled but the Elder map implicit is not in the stats catalog')
    }
  }

  // Unenchanted Heist Blueprints: NOT `# Enchant Modifiers` so comps exclude
  // Enchanted Armaments / other enchanted listings. Honors the Exclude Enchanted chip.
  const excludeEnchantChip = statFilters.find((f) => f.id === 'misc.exclude_enchanted')
  if (excludeEnchantChip?.enabled) {
    const enchantModsPseudoId = resolveEnchantModsPseudoId()
    if (enchantModsPseudoId) {
      statGroups.push({
        type: 'not',
        filters: [{ id: enchantModsPseudoId, value: {} }],
      })
    } else {
      recordMainBreadcrumb('trade: Exclude Enchanted enabled but Enchant Modifiers pseudo id not in stats catalog')
    }
  }

  query.stats = statGroups.length > 0 ? statGroups : [{ type: 'and', filters: [] }]

  // Add trade filters: collapse by account, price currency option, optional listed-time.
  // The "equivalent" pseudo-option isn't valid for trade_filters.price.option -- sending
  // it drops the whole filter block and returns broken results. APT/EE2 omit the price
  // filter entirely in that mode and do the equivalence math client-side; same here.
  const existing = (query.filters as Record<string, unknown>) ?? {}
  const tradeFiltersInner: Record<string, unknown> = {}
  // Only send the collapse option when grouping is wanted; sending 'false' is
  // not the same as omitting it and produces ungrouped-but-noisy results.
  if (collapseListings) {
    tradeFiltersInner.collapse = { option: 'true' }
  }
  if (priceOption !== dialect.priceEquivalent) {
    tradeFiltersInner.price = { min: null, max: null, option: priceOption }
  }
  if (listedTime) tradeFiltersInner.indexed = { option: listedTime }
  query.filters = {
    ...existing,
    trade_filters: { disabled: false, filters: tradeFiltersInner },
  }

  return { body: { query, sort: { price: 'asc' } }, loginRequiredField }
}

/** Build the `type` field of a gem trade query. Returns the discriminator shape for
 *  transfigured gems (resolved to the Vaal half when the gem has a Vaal alt), a plain
 *  string for non-transfigured gems. */
export function buildGemTypeField(
  baseType: string,
  vaalGem: boolean | undefined,
): string | { option: string; discriminator: string } {
  const disc = TRANSFIGURED_GEM_DISC[baseType]
  if (disc) {
    // The transfiguration suffix is the LAST " of " -- base skills whose own name
    // carries one (Wave of Conviction, Rain of Arrows, Eye of Winter, Orb of Storms)
    // get cut down to a bare "Wave" on the first, which trade rejects with
    // "Discriminator did not match the specified item base type" (#589).
    const baseGem = baseType.slice(0, baseType.lastIndexOf(' of '))
    return { option: vaalGem ? vaalGemType(baseGem) : baseGem, discriminator: disc }
  }
  if (vaalGem && !baseType.startsWith('Vaal ')) return vaalGemType(baseType)
  return baseType
}
