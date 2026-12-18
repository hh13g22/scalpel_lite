import { useEffect, useMemo, useState } from 'react'
import { buildCraft, type CraftFailure, type CraftResult } from '@shared/crafting/craft-model'
import { BASIC_CURRENCIES, type CurrencyId, type Grade } from '@shared/crafting/currency'
import { modData } from '@shared/crafting/mod-data'
import { m } from '@shared/paraglide/messages.js'
import { RARITY_COLORS } from '@shared/rarity-colors'
import type { PoeItem } from '@shared/types'
import { CurrencyBar, iconOf, shortName } from './CurrencyBar'
import { type ChanceColumn, SideSection } from './SideSection'
import { useCraftSelection } from './use-craft-selection'

type Ok = Extract<CraftResult, { ok: true }>

function failureText(reason: CraftFailure, item: PoeItem): string {
  if (reason === 'simple-copy') return m.craft_simple_copy()
  if (reason === 'not-craftable') return m.craft_not_craftable()
  if (reason === 'unknown-base') return m.craft_unknown_base({ base: item.baseType ?? '?', version: modData.version })
  return m.craft_not_an_item()
}

/** The chance columns: one set, or one per picked adding currency. */
function columnsOf(r: Ok): ChanceColumn[] {
  if (r.chancesBy) {
    return r.chancesBy.map((c) => {
      const name = r.picked.find((p) => p.currency.id === c.id)?.currency.name ?? c.id
      return { label: shortName(name), chances: c.chances }
    })
  }
  return [{ chances: r.chances }]
}

function ChanceNotes({ r }: { r: Ok }): JSX.Element | null {
  const all = r.chancesBy ? r.chancesBy.map((c) => c.chances) : [r.chances]
  if (!all.some(Boolean)) return null
  const partial = all.some((c) => c && [...c.families.values()].some((f) => f.partial))
  const notes = [
    m.craft_chance_note(),
    r.splitChances && m.craft_chance_split(),
    r.weightsEstimated && m.craft_chance_estimated(),
    all.some((c) => c?.incomplete) && m.craft_chance_incomplete(),
    partial && m.craft_chance_partial(),
  ].filter(Boolean)
  return (
    <div className="px-[14px] py-2 text-[10px] text-text-dim flex flex-col gap-[2px]">
      {notes.map((n) => (
        <div key={n as string}>{n}</div>
      ))}
    </div>
  )
}

function Message({ title, body }: { title: string; body?: string }): JSX.Element {
  return (
    <div className="px-6 py-8 text-center">
      <div className="text-sm text-text font-semibold">{title}</div>
      {body && <div className="text-[11px] text-text-dim mt-2">{body}</div>}
    </div>
  )
}

export function CraftPanel({ item }: { item: PoeItem | null }): JSX.Element {
  const [stored, setStored] = useCraftSelection()
  const [omens, setOmens] = useState<string[]>([])
  const text = item?.originalItemText
  // Omens are used up: each item starts without.
  useEffect(() => setOmens([]), [text])

  const result = useMemo((): CraftResult | null => {
    if (!text) return null
    const first = buildCraft(text, { ...stored, omens })
    // None of the user's picks works on this item: show the first basic orb that does
    // (Exalted first), without changing what's stored for the next item.
    if (!first.ok || !stored.currencies.length || stored.currencies.some((id) => !first.currencyErrors[id]))
      return first
    const usable = BASIC_CURRENCIES.filter((id) => !first.currencyErrors[id])
    const fallback = usable.includes('exalted') ? 'exalted' : usable[0]
    return fallback ? buildCraft(text, { ...stored, currencies: [fallback], omens }) : first
  }, [text, stored, omens])

  if (!item || !result) return <Message title={m.craft_empty_title()} body={m.craft_empty_body()} />
  if (!result.ok) return <Message title={failureText(result.reason, item)} />

  const r = result
  const picked = r.picked.map((p) => p.currency.id)
  const grades = Object.fromEntries(r.picked.map((p) => [p.currency.id, p.grade])) as Partial<Record<CurrencyId, Grade>>
  const toggle = (id: CurrencyId) =>
    setStored((s) => ({ ...s, currencies: picked.includes(id) ? picked.filter((c) => c !== id) : [...picked, id] }))
  const columns = columnsOf(r)
  const rarityColor = RARITY_COLORS[r.item.rarity] ?? 'var(--text)'
  const title = r.item.name ?? r.item.baseType

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-bg">
      <div
        data-testid="craft-header"
        className="bg-bg-card border-b border-border px-[14px] py-[10px]"
        style={{ borderLeft: `3px solid ${rarityColor}`, color: rarityColor }}
      >
        <div className="font-bold text-sm truncate">{title}</div>
        {r.baseName !== title && <div className="text-[12px] truncate">{r.baseName}</div>}
        <div className="text-text-dim text-[11px] flex gap-2">
          <span>{r.item.rarity}</span>
          {r.item.itemLevel !== undefined && <span>iLvl {r.item.itemLevel}</span>}
          {r.item.corrupted && <span className="text-danger">Corrupted</span>}
        </div>
      </div>

      <CurrencyBar
        picked={picked}
        grades={grades}
        omens={omens}
        errors={r.currencyErrors}
        itemClass={r.itemClass}
        onToggle={toggle}
        onGrade={(id, grade) => setStored((s) => ({ ...s, grades: { ...s.grades, [id]: grade } }))}
        onToggleOmen={(name) => setOmens((o) => (o.includes(name) ? o.filter((x) => x !== name) : [...o, name]))}
      />

      <div className="flex-1 overflow-y-auto">
        {r.picked.length > 0 && (
          <div className="px-[14px] py-2 flex flex-col gap-1 border-b border-border">
            {r.picked.map((p) => {
              const { error, removal, info, note, bone, materials } = p.outcome
              const uses = bone ? [bone] : (materials ?? [])
              return (
                <div key={p.currency.id} data-testid="picked-currency" className="flex items-start gap-2 text-[11px]">
                  <img
                    src={iconOf(p.currency, r.itemClass)}
                    alt=""
                    className="shrink-0"
                    style={{ width: 16, height: 16 }}
                  />
                  <div className="min-w-0">
                    <span className="font-semibold text-text">{p.currency.name}</span>{' '}
                    {uses.length > 0 && (
                      <span data-testid="uses-material" className="text-text-dim">
                        {'('}
                        {uses.map((u, i) => (
                          <span key={u.name}>
                            {i > 0 && ' or '}
                            <img
                              src={u.icon}
                              alt=""
                              className="inline align-[-3px]"
                              style={{ width: 14, height: 14 }}
                            />{' '}
                            <span className="text-text">{u.name}</span>
                          </span>
                        ))}
                        {')'}{' '}
                      </span>
                    )}
                    {error ? (
                      <span className="text-danger">{error}</span>
                    ) : (
                      <>
                        {removal && <span className="text-danger">{removal} </span>}
                        <span className="text-text-dim">
                          {[info, note].filter(Boolean).join(' ') || (!removal && p.currency.effect)}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
        {r.noneApplies && <Message title={m.craft_none_applies()} />}

        {r.uniqueMods.length > 0 && (
          <section className="px-[14px] py-2 border-b border-border">
            <span className="settings-section-title">{m.craft_unique_mods()}</span>
            {r.uniqueMods.map((mod) => (
              <div key={mod.lines.join('|')} className="text-[12px] text-text py-[2px]">
                {mod.lines.join(' / ')}
              </div>
            ))}
          </section>
        )}

        {r.sides
          .filter((side) => side.slot.max > 0 || side.mods.length > 0)
          .map((side) => (
            <SideSection key={side.key} side={side} columns={columns} />
          ))}

        {r.enchants.length > 0 && (
          <section className="px-[14px] py-2 border-b border-border">
            <span className="settings-section-title">{m.craft_enchants()}</span>
            {r.enchants.map((f) => (
              <div key={f.type} className="text-[12px] text-text py-[2px]">
                {f.tiers[0]?.text.replace(/\n/g, ' / ') ?? f.type}
              </div>
            ))}
          </section>
        )}
        {r.essences.length > 0 && (
          <section className="px-[14px] py-2 border-b border-border">
            <span className="settings-section-title">{m.craft_essences()}</span>
            {r.essences.map((e) => (
              <div key={e.name} className="flex items-center gap-2 text-[12px] py-[2px]">
                <img src={e.icon} alt="" style={{ width: 16, height: 16 }} />
                <span className="text-text-dim w-[120px] shrink-0 truncate">
                  {e.name.replace(/Essence of (the )?/, '')}
                </span>
                <span className="text-text flex-1 min-w-0">{e.text.replace(/\n/g, ' / ')}</span>
              </div>
            ))}
          </section>
        )}

        <ChanceNotes r={r} />
      </div>
    </div>
  )
}
