import { useState } from 'react'
import {
  AVAILABLE_CURRENCIES,
  type CurrencyDef,
  type CurrencyId,
  currencyById,
  type Grade,
  type GradeDef,
  gradesFor,
  omensFor,
  reforgeIcon,
  reforgeMaterials,
} from '@shared/crafting/currency'
import { m } from '@shared/paraglide/messages.js'
import { FilterChip } from '../../components/primitives/FilterChip'

/** "Orb of Transmutation" → "Transmutation", "Exalted Orb" → "Exalted", "Abyssal bones (Desecration)" → "Abyssal bones". */
export const shortName = (name: string) =>
  name
    .replace(/ \(.*\)$/, '')
    .replace(/^Orb of /, '')
    .replace(/ Orb$/, '')

export const iconOf = (c: CurrencyDef, itemClass?: string) => (c.id === 'reforge' && reforgeIcon(itemClass)) || c.icon

/** A currency as its icon only (the name is in the hover text and for screen readers),
 *  with FilterChip's on/off/disabled look. Falls back to the short name when the
 *  icon can't load (offline). */
function CurrencyButton({
  currency,
  icon,
  active,
  disabled,
  title,
  onClick,
}: {
  currency: CurrencyDef
  icon: string
  active: boolean
  disabled: boolean
  title: string
  onClick: () => void
}): JSX.Element {
  const [broken, setBroken] = useState(false)
  return (
    <button
      type="button"
      aria-label={currency.name}
      aria-pressed={active}
      title={title}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className="relative flex items-center justify-center min-w-[34px] h-[34px] px-[2px] rounded-lg select-none focus-visible:ring-2 focus-visible:ring-accent"
      style={{
        cursor: disabled ? 'default' : 'pointer',
        background: active ? 'color-mix(in srgb, var(--accent) 13%, transparent)' : 'rgba(0,0,0,0.25)',
        border: active ? '2px solid color-mix(in srgb, var(--accent) 55%, transparent)' : '2px solid var(--border)',
        opacity: disabled ? 0.3 : active ? 1 : 0.6,
        filter: disabled ? 'grayscale(1)' : undefined,
      }}
    >
      {broken ? (
        <span className="text-[10px] font-semibold text-text-dim px-1">{shortName(currency.name)}</span>
      ) : (
        <img
          src={icon}
          alt=""
          draggable={false}
          onError={() => setBroken(true)}
          style={{ width: 26, height: 26, objectFit: 'contain' }}
        />
      )}
    </button>
  )
}

const gradeTitle = (g: GradeDef) =>
  [
    g.tip,
    g.minLevel ? `Only modifiers of level ${g.minLevel} or more` : '',
    g.maxItemLevel ? `Only on items of level ${g.maxItemLevel} or less` : '',
  ]
    .filter(Boolean)
    .join('\n')

export function CurrencyBar({
  picked,
  grades,
  omens,
  errors,
  itemClass,
  onToggle,
  onGrade,
  onToggleOmen,
}: {
  picked: CurrencyId[]
  /** The grade in use for each picked currency. */
  grades: Partial<Record<CurrencyId, Grade>>
  omens: string[]
  /** Why each currency can't be used on this item. */
  errors: Partial<Record<CurrencyId, string>>
  itemClass?: string
  onToggle: (id: CurrencyId) => void
  onGrade: (id: CurrencyId, grade: Grade) => void
  onToggleOmen: (name: string) => void
}): JSX.Element {
  const pickedDefs = picked.map(currencyById)
  return (
    <div className="px-[14px] py-2 border-b border-border flex flex-col gap-[6px]">
      <div className="flex flex-wrap gap-1">
        {AVAILABLE_CURRENCIES.map((c) => (
          <CurrencyButton
            key={c.id}
            currency={c}
            icon={iconOf(c, itemClass)}
            active={picked.includes(c.id)}
            disabled={!!errors[c.id] && !picked.includes(c.id)}
            title={
              errors[c.id]
                ? m.craft_currency_unusable({ name: c.name, reason: errors[c.id]! })
                : `${c.name}\n${c.effect}`
            }
            onClick={() => onToggle(c.id)}
          />
        ))}
      </div>
      {pickedDefs.map((c) => {
        const options = gradesFor(c, itemClass) ?? []
        if (options.length < 2) return null
        return (
          <div key={c.id} className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] text-text-dim w-[72px] truncate">{shortName(c.name)}</span>
            {options.map((g) => {
              // Reforging: name the grade by the material for this item (Crimson Iron, Bloodvial of Komaki…).
              const mats = c.id === 'reforge' ? reforgeMaterials(itemClass, g.id) : []
              return (
                <FilterChip
                  key={g.id}
                  label={mats.length ? mats.map((x) => x.name).join(' / ') : g.label}
                  icon={mats[0]?.icon}
                  active={grades[c.id] === g.id}
                  title={[mats.length ? g.label : '', gradeTitle(g)].filter(Boolean).join('\n') || undefined}
                  onClick={() => onGrade(c.id, g.id)}
                />
              )
            })}
          </div>
        )
      })}
      {pickedDefs.some((c) => omensFor(c.id, itemClass).length) && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-text-dim w-[72px]">{m.craft_omens()}</span>
          {pickedDefs
            .flatMap((c) => omensFor(c.id, itemClass))
            .map((o) => (
              <FilterChip
                key={o.name}
                label={o.name.replace(/^Omen of (the )?/, '')}
                icon={o.icon}
                active={omens.includes(o.name)}
                title={`${o.name}\n${o.effect}`}
                onClick={() => onToggleOmen(o.name)}
              />
            ))}
        </div>
      )}
    </div>
  )
}
