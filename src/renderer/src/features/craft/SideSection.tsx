import { type Chances, familyKey, formatChance, tierShares } from '@shared/crafting/chances'
import { type CraftSide, chanceLabel, tierSpan } from '@shared/crafting/craft-model'
import type { CombinedFamily } from '@shared/crafting/currency'
import { m } from '@shared/paraglide/messages.js'
import { useGameText } from '../../shared/use-game-text'

/** One chance column: the single set of chances, or one per picked currency. */
export interface ChanceColumn {
  label?: string
  chances: Chances | null
}

const lines = (text: string) => text.split('\n')

/** Every tier of the family with its level, then each tier's share within the family. */
function familyTitle(f: CombinedFamily, mod: (en: string) => string): string {
  const tiers = f.tiers.map((t) => `T${t.tier}  lvl ${t.level}  ${mod(t.text.replace(/\n/g, ' / '))}`)
  const shares = tierShares(f)
  const odds = shares.size
    ? m.craft_tier_odds({
        odds: f.tiers
          .map((t) => `T${t.tier} ${shares.has(t.tier) ? formatChance(shares.get(t.tier)!) : '?'}`)
          .join(' · '),
      })
    : ''
  return [...tiers, odds].filter(Boolean).join('\n')
}

/** The chance, over a faint bar as wide as the chance (full width at 25 % or more),
 *  so the likely outcomes stand out at a glance. */
function ChanceCell({ family, chances }: { family: CombinedFamily; chances: Chances | null }): JSX.Element {
  const chance = chances?.families.get(familyKey(family))?.chance
  const width = chance === undefined ? 0 : Math.min(1, chance / 0.25) * 100
  return (
    <span className="relative w-[52px] shrink-0 text-right text-accent tabular-nums">
      {width > 0 && (
        <span
          aria-hidden
          className="absolute right-0 top-[3px] bottom-[3px] rounded-sm"
          style={{ width: `${width}%`, background: 'color-mix(in srgb, var(--accent) 16%, transparent)' }}
        />
      )}
      <span className="relative pr-[2px]">{chances ? chanceLabel(family, chances) : ''}</span>
    </span>
  )
}

export function SideSection({
  side,
  columns,
  onMark,
}: {
  side: CraftSide
  columns: ChanceColumn[]
  /** Reforging: a modifier line was clicked (index in the item's mods). */
  onMark: (index: number) => void
}): JSX.Element {
  const gameText = useGameText()
  const label = side.key === 'prefixes' ? m.craft_prefixes() : m.craft_suffixes()
  const headed = columns.some((c) => c.label)
  return (
    <section data-side={side.key} className="px-[14px] py-2 border-b border-border">
      <div className="flex items-baseline justify-between">
        <span className="settings-section-title">{label}</span>
        <span className="text-[11px] text-text-dim tabular-nums">
          {side.slot.used}/{side.slot.max}
        </span>
      </div>

      {side.mods.map(({ mod, index, fractured, removedBy, fractureChance, markable, marked }) => {
        const removeChances = [...new Set((removedBy ?? []).flatMap((r) => (r.chance === undefined ? [] : [r.chance])))]
        const row = 'flex items-start gap-2 py-[2px] text-[12px]'
        const content = (
          <>
            <span
              className={`w-[46px] shrink-0 text-[11px] ${mod.tier === 1 ? 'text-accent font-bold' : 'text-text-dim'}`}
            >
              {mod.tier ? `T${mod.tier}` : ''}
            </span>
            <span className={`flex-1 min-w-0 ${removedBy ? 'line-through decoration-danger' : ''} text-text`}>
              {mod.lines.map((l) => (
                <div key={l}>{gameText.mod(l)}</div>
              ))}
            </span>
            {marked && <span className="text-[11px] text-accent font-semibold shrink-0">{m.craft_marked()}</span>}
            {fractured && <span className="text-[10px] text-accent shrink-0">{m.craft_fractured()}</span>}
            {removeChances.length > 0 && (
              <span className="text-[11px] text-danger shrink-0 tabular-nums">
                {m.craft_removed_by({ chance: removeChances.map(formatChance).join(' / ') })}
              </span>
            )}
            {fractureChance !== undefined && (
              <span className="text-[11px] text-accent shrink-0 tabular-nums">
                {m.craft_fracture_chance({ chance: formatChance(fractureChance) })}
              </span>
            )}
          </>
        )
        return markable ? (
          <button
            key={index}
            type="button"
            aria-pressed={marked}
            title={marked ? m.craft_unmark() : m.craft_mark()}
            onClick={() => onMark(index)}
            className={`${row} w-[calc(100%+12px)] -mx-[6px] my-[1px] px-[6px] text-left font-normal !rounded border-0 cursor-pointer hover:!bg-bg-hover focus-visible:ring-2 focus-visible:ring-accent`}
            style={{ background: marked ? 'color-mix(in srgb, var(--accent) 18%, transparent)' : 'transparent' }}
          >
            {content}
          </button>
        ) : (
          <div key={index} className={row}>
            {content}
          </div>
        )
      })}

      {side.showAdds && (
        <>
          <div className="flex items-end gap-2 mt-2 mb-[2px]">
            <div className="flex-1 min-w-0">
              <div
                className={`text-[10px] uppercase tracking-[1px] font-bold ${side.destructive ? 'text-danger' : 'text-text-dim'}`}
              >
                {side.title}
              </div>
              {side.destructive && <div className="text-[10px] text-danger">{m.craft_destructive()}</div>}
            </div>
            {headed &&
              columns.map((c) => (
                <span
                  key={c.label}
                  data-testid="chance-header"
                  className="w-[52px] shrink-0 text-right text-[10px] text-text-dim truncate"
                >
                  {c.label}
                </span>
              ))}
          </div>
          {side.adds.map((f) => (
            <div
              key={`${f.kind}:${f.type}`}
              className="flex items-start gap-2 py-[2px] text-[12px] rounded hover:bg-bg-hover"
              title={familyTitle(f, gameText.mod)}
            >
              <span className="w-[46px] shrink-0 text-text-dim text-[11px]">{tierSpan(f.tiers)}</span>
              <span className="flex-1 min-w-0 text-text">
                {lines(f.tiers[0]?.text ?? f.type).map((l) => (
                  <div key={l}>{gameText.mod(l)}</div>
                ))}
              </span>
              {columns.map((c, i) => (
                <ChanceCell key={c.label ?? i} family={f} chances={c.chances} />
              ))}
            </div>
          ))}
        </>
      )}
    </section>
  )
}
