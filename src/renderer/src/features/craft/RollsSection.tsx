import { formatChance } from '@shared/crafting/chances'
import type { ItemRolls } from '@shared/crafting/rolls'
import { m } from '@shared/paraglide/messages.js'
import { useGameText } from '../../shared/use-game-text'

const percent = (x: number) => `${Math.round(x * 100)} %`

/** Roll quality bar: red for low rolls, accent for good ones. */
function QualityBar({ quality }: { quality: number }): JSX.Element {
  return (
    <span className="w-[44px] h-[5px] rounded-full bg-black/40 overflow-hidden shrink-0" aria-hidden>
      <span
        className="block h-full rounded-full"
        style={{
          width: `${Math.max(4, quality * 100)}%`,
          background: quality >= 0.75 ? 'var(--accent)' : quality >= 0.4 ? 'var(--text-dim)' : 'var(--danger)',
        }}
      />
    </span>
  )
}

/** What a Divine Orb would do: each mod's roll within its tier and the chance a Divine raises it. */
export function RollsSection({ rolls }: { rolls: ItemRolls }): JSX.Element | null {
  const gameText = useGameText()
  if (rolls.mods.length === 0) return null
  return (
    <section data-testid="divine-rolls" className="px-[14px] py-2 border-b border-border">
      <div className="flex items-baseline justify-between gap-2">
        <span className="settings-section-title">{m.craft_rolls_title()}</span>
        <span className="text-[11px] text-text-dim tabular-nums">
          {m.craft_rolls_summary({ average: percent(rolls.average), chance: formatChance(rolls.better) })}
        </span>
      </div>
      <div className="flex justify-end gap-2 text-[10px] text-text-dim mt-1">
        <span className="w-[80px] text-right">{m.craft_rolls_roll()}</span>
        <span className="w-[52px] text-right" title={m.craft_rolls_better_hint()}>
          {m.craft_rolls_better()}
        </span>
      </div>
      {rolls.mods.map(({ mod, index, roll }) => (
        <div key={index} className="flex items-start gap-2 py-[2px] text-[12px]">
          <span
            className={`w-[46px] shrink-0 text-[11px] ${mod.tier === 1 ? 'text-accent font-bold' : 'text-text-dim'}`}
          >
            {mod.tier ? `T${mod.tier}` : mod.kind === 'implicit' ? m.craft_implicit_short() : ''}
          </span>
          <span className="flex-1 min-w-0 text-text">
            {gameText
              .mod(mod.lines.map((l) => l.replace(/ \(implicit\)$/, '')).join('\n'))
              .split('\n')
              .map((l) => (
                <div key={l}>{l}</div>
              ))}
          </span>
          <span className="w-[80px] shrink-0 flex items-center justify-end gap-[6px] tabular-nums text-[11px] text-text">
            <QualityBar quality={roll.quality} />
            {percent(roll.quality)}
          </span>
          <span className="w-[52px] shrink-0 text-right tabular-nums text-accent">
            {roll.perfect ? (
              <span className="text-text-dim">{m.craft_rolls_perfect()}</span>
            ) : (
              formatChance(roll.better)
            )}
          </span>
        </div>
      ))}
      {rolls.locked > 0 && (
        <div className="text-[10px] text-text-dim mt-1">{m.craft_rolls_locked({ count: rolls.locked })}</div>
      )}
    </section>
  )
}
