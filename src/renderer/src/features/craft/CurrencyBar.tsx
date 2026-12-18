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
} from '@shared/crafting/currency'
import { m } from '@shared/paraglide/messages.js'
import { FilterChip } from '../../components/primitives/FilterChip'

/** "Orb of Transmutation" → "Transmutation", "Exalted Orb" → "Exalted", "Abyssal bones (Desecration)" → "Abyssal bones". */
export const shortName = (name: string) =>
  name
    .replace(/ \(.*\)$/, '')
    .replace(/^Orb of /, '')
    .replace(/ Orb$/, '')

const iconOf = (c: CurrencyDef, itemClass?: string) => (c.id === 'reforge' && reforgeIcon(itemClass)) || c.icon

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
          <FilterChip
            key={c.id}
            label={shortName(c.name)}
            icon={iconOf(c, itemClass)}
            active={picked.includes(c.id)}
            disabled={!!errors[c.id] && !picked.includes(c.id)}
            title={errors[c.id] ? m.craft_currency_unusable({ name: c.name, reason: errors[c.id]! }) : c.effect}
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
            {options.map((g) => (
              <FilterChip
                key={g.id}
                label={g.label}
                active={grades[c.id] === g.id}
                title={gradeTitle(g) || undefined}
                onClick={() => onGrade(c.id, g.id)}
              />
            ))}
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
