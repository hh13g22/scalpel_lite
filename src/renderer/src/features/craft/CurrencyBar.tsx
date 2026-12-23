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
import { useGameText } from '../../shared/use-game-text'
import type { CnText } from '@shared/cn/cn-text'

/** "Orb of Transmutation" → "Transmutation", "Exalted Orb" → "Exalted", "Abyssal bones (Desecration)" → "Abyssal bones". */
export const shortName = (name: string, t?: CnText) =>
  (t?.text(name) ?? name)
    .replace(/（.*）$/, '')
    .replace(/ \(.*\)$/, '')
    .replace(/^Orb of /, '')
    .replace(/ Orb$/, '')

export const iconOf = (c: CurrencyDef, itemClass?: string) => (c.id === 'reforge' && reforgeIcon(itemClass)) || c.icon

/** A currency, material or omen as its icon only (the name is in the hover text and for
 *  screen readers), with FilterChip's on/off/disabled look. Falls back to the short name
 *  when the icon can't load (offline). */
function IconButton({
  name,
  icon,
  active,
  disabled = false,
  title,
  small = false,
  onClick,
}: {
  name: string
  icon: string
  active: boolean
  disabled?: boolean
  title: string
  small?: boolean
  onClick: () => void
}): JSX.Element {
  const [broken, setBroken] = useState(false)
  const box = small ? 28 : 34
  const img = small ? 20 : 26
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={active}
      title={title}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className="relative flex items-center justify-center px-[2px] rounded-lg select-none focus-visible:ring-2 focus-visible:ring-accent"
      style={{
        minWidth: box,
        height: box,
        cursor: disabled ? 'default' : 'pointer',
        background: active ? 'color-mix(in srgb, var(--accent) 13%, transparent)' : 'rgba(0,0,0,0.25)',
        border: active ? '2px solid color-mix(in srgb, var(--accent) 55%, transparent)' : '2px solid var(--border)',
        opacity: disabled ? 0.3 : active ? 1 : 0.6,
        filter: disabled ? 'grayscale(1)' : undefined,
      }}
    >
      {broken ? (
        <span className="text-[10px] font-semibold text-text-dim px-1">{shortName(name)}</span>
      ) : (
        <img
          src={icon}
          alt=""
          draggable={false}
          onError={() => setBroken(true)}
          style={{ width: img, height: img, objectFit: 'contain' }}
        />
      )}
    </button>
  )
}

/** An omen or material: just its icon until picked, then icon and name, so only what's
 *  in use takes room. */
function Pickable({
  name,
  label,
  icon,
  active,
  title,
  onClick,
}: {
  name: string
  label: string
  icon: string
  active: boolean
  title: string
  onClick: () => void
}): JSX.Element {
  return active ? (
    <FilterChip label={label} icon={icon} active title={title} onClick={onClick} />
  ) : (
    <IconButton name={name} icon={icon} active={false} small title={title} onClick={onClick} />
  )
}

const gradeTitle = (g: GradeDef, t: CnText) =>
  [
    g.tip,
    g.minLevel ? `Only modifiers of level ${g.minLevel} or more` : '',
    g.maxItemLevel ? `Only on items of level ${g.maxItemLevel} or less` : '',
  ]
    .filter((s) => !!s)
    .map((s) => t.mod(s!))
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
  const gameText = useGameText()
  const pickedDefs = picked.map(currencyById)
  return (
    <div className="px-[14px] py-2 border-b border-border flex flex-col gap-[6px]">
      <div className="flex flex-wrap gap-1">
        {AVAILABLE_CURRENCIES.map((c) => (
          <IconButton
            key={c.id}
            name={gameText.text(c.name)}
            icon={iconOf(c, itemClass)}
            active={picked.includes(c.id)}
            disabled={!!errors[c.id] && !picked.includes(c.id)}
            title={
              errors[c.id]
                ? m.craft_currency_unusable({ name: gameText.text(c.name), reason: gameText.mod(errors[c.id]!) })
                : [
                    gameText.text(c.name),
                    gameText.mod(c.effect),
                    !picked.includes(c.id) && picked.length >= 2 ? m.craft_max_two() : '',
                  ]
                    .filter(Boolean)
                    .join('\n')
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
            <span className="text-[10px] text-text-dim w-[64px] truncate">{shortName(c.name, gameText)}</span>
            {options.map((g) => {
              // Reforging: name the grade by the material for this item (Crimson Iron, Bloodvial of Komaki…).
              const mats = c.id === 'reforge' ? reforgeMaterials(itemClass, g.id) : []
              const active = grades[c.id] === g.id
              if (mats.length) {
                const label = mats.map((x) => gameText.name(x.name)).join(' / ')
                return (
                  <Pickable
                    key={g.id}
                    name={label}
                    label={label}
                    icon={mats[0].icon}
                    active={active}
                    title={[label, gameText.mod(g.label), gradeTitle(g, gameText)].filter(Boolean).join('\n')}
                    onClick={() => onGrade(c.id, g.id)}
                  />
                )
              }
              return (
                <FilterChip
                  key={g.id}
                  label={gameText.mod(g.label)}
                  active={active}
                  title={gradeTitle(g, gameText) || undefined}
                  onClick={() => onGrade(c.id, g.id)}
                />
              )
            })}
          </div>
        )
      })}
      {pickedDefs.some((c) => omensFor(c.id, itemClass).length) && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-text-dim w-[64px]">{m.craft_omens()}</span>
          {/* Essences and alloys share their omens: list each once. */}
          {[...new Map(pickedDefs.flatMap((c) => omensFor(c.id, itemClass)).map((o) => [o.name, o])).values()].map(
            (o) => (
              <Pickable
                key={o.name}
                name={gameText.name(o.name)}
                label={gameText.name(o.name).replace(/^Omen of (the )?|预兆$/, '')}
                icon={o.icon}
                active={omens.includes(o.name)}
                title={`${gameText.name(o.name)}\n${gameText.mod(o.effect)}`}
                onClick={() => onToggleOmen(o.name)}
              />
            ),
          )}
        </div>
      )}
    </div>
  )
}
