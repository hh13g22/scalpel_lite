import { useEffect, useMemo, useState } from 'react'
import { buildCraft, type CraftFailure, type CraftResult } from '@shared/crafting/craft-model'
import { BASIC_CURRENCIES, type CurrencyId, type Grade } from '@shared/crafting/currency'
import { modData } from '@shared/crafting/mod-data'
import { m } from '@shared/paraglide/messages.js'
import { RARITY_COLORS } from '@shared/rarity-colors'
import type { PoeItem } from '@shared/types'
import { itemRolls } from '@shared/crafting/rolls'
import { CurrencyBar, iconOf, shortName } from './CurrencyBar'
import { RollsSection } from './RollsSection'
import { type ChanceColumn, SideSection } from './SideSection'
import { usePersistedJSON } from '../regex/mapmods-helpers'
import { MAX_PICKED, useCraftSelection } from './use-craft-selection'
import { useGameText } from '../../shared/use-game-text'
import type { CnText } from '@shared/cn/cn-text'

type Ok = Extract<CraftResult, { ok: true }>

function failureText(reason: CraftFailure, item: PoeItem): string {
  if (reason === 'simple-copy') return m.craft_simple_copy()
  if (reason === 'not-craftable') return m.craft_not_craftable()
  if (reason === 'unknown-base') return m.craft_unknown_base({ base: item.baseType ?? '?', version: modData.version })
  return m.craft_not_an_item()
}

/** The chance columns: one set, or one per picked adding currency. */
function columnsOf(r: Ok, gameText: CnText): ChanceColumn[] {
  if (r.chancesBy) {
    return r.chancesBy.map((c) => {
      const name = r.picked.find((p) => p.currency.id === c.id)?.currency.name ?? c.id
      return { label: shortName(name, gameText), chances: c.chances }
    })
  }
  return [{ chances: r.chances }]
}

function ChanceNotes({ r }: { r: Ok }): JSX.Element | null {
  const all = r.chancesBy ? r.chancesBy.map((c) => c.chances) : [r.chances]
  if (!all.some(Boolean)) return null
  const partial = all.some((c) => c && [...c.families.values()].some((f) => f.partial))
  const reveals = r.picked.some((p) => p.outcome.reveals)
  const notes = [
    (!reveals || r.chancesBy) && m.craft_chance_note(),
    reveals && m.craft_chance_reveal(),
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
  const gameText = useGameText()
  const [stored, setStored] = useCraftSelection()
  const [tips, setTips] = usePersistedJSON<boolean>('craft:tips', true, (v) => v !== false)
  const [omens, setOmens] = useState<string[]>([])
  const text = item?.originalItemText
  // Reforging: the modifier line clicked (its index in the item's mods).
  const [mark, setMark] = useState<number | undefined>()
  // Omens are used up and marks belong to one item: each item starts without.
  useEffect(() => {
    setOmens([])
    setMark(undefined)
  }, [text])

  const result = useMemo((): CraftResult | null => {
    if (!text) return null
    const first = buildCraft(text, { ...stored, omens, mark })
    if (!first.ok || !stored.currencies.length) return first
    // Picks are kept between items. Leave out the ones this item can't take (an Exalted Orb on a
    // full item), or their error reads as if it were about the other pick.
    const working = stored.currencies.filter((id) => !first.currencyErrors[id])
    if (working.length === stored.currencies.length) return first
    if (working.length) return buildCraft(text, { ...stored, currencies: working, omens, mark })
    // None works: show the first basic orb that does (Exalted first), without changing what's
    // stored for the next item.
    const usable = BASIC_CURRENCIES.filter((id) => !first.currencyErrors[id])
    const fallback = usable.includes('exalted') ? 'exalted' : usable[0]
    return fallback ? buildCraft(text, { ...stored, currencies: [fallback], omens, mark }) : first
  }, [text, stored, omens, mark])

  if (!item || !result) return <Message title={m.craft_empty_title()} body={m.craft_empty_body()} />
  if (!result.ok) return <Message title={failureText(result.reason, item)} />

  const r = result
  const picked = r.picked.map((p) => p.currency.id)
  const grades = Object.fromEntries(r.picked.map((p) => [p.currency.id, p.grade])) as Partial<Record<CurrencyId, Grade>>
  // Two at most: a third pick replaces the oldest.
  const toggle = (id: CurrencyId) =>
    setStored((s) => ({
      ...s,
      currencies: picked.includes(id) ? picked.filter((c) => c !== id) : [...picked, id].slice(-MAX_PICKED),
    }))
  // Tips on: what each currency will do. Tips off: only why one can't be used.
  const tipLines = r.picked.flatMap((p) => {
    const { error, removal, info, note, bone, materials } = p.outcome
    if (!tips && !error) return []
    if (!error && !removal && !info && !note && !bone && !materials?.length) return []
    const uses = (bone ? [bone] : (materials ?? [])).map((u) => gameText.text(u.name)).join(` ${m.craft_or()} `)
    return [
      {
        p,
        uses: tips ? uses : '',
        danger: gameText.text(error ?? (tips ? (removal ?? '') : '')),
        text:
          tips && !error
            ? [info, note]
                .map((s) => gameText.text(s ?? ''))
                .filter(Boolean)
                .join(' ')
            : '',
      },
    ]
  })
  const columns = columnsOf(r, gameText)
  // Divine: each mod's roll and the odds a Divine raises it. Alone, it replaces the
  // affix lists (they would only repeat the same mods).
  const divine = r.picked.some((p) => p.currency.id === 'divine' && !p.outcome.error)
  const rolls = divine ? itemRolls(r.item, { implicitsOnly: omens.includes('Omen of the Blessed') }) : null
  const divineOnly = !!rolls?.mods.length && r.picked.length === 1
  const rarityColor = RARITY_COLORS[r.item.rarity] ?? 'var(--text)'
  const title = r.item.name ?? r.item.baseType

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-bg">
      <div
        data-testid="craft-header"
        className="bg-bg-card border-b border-border px-[14px] py-[10px] flex items-start gap-2"
        style={{ borderLeft: `3px solid ${rarityColor}`, color: rarityColor }}
      >
        <div className="flex-1 min-w-0">
          <div className="font-bold text-sm truncate">{title}</div>
          {r.baseName !== title && <div className="text-[12px] truncate">{r.baseName}</div>}
          <div className="text-text-dim text-[11px] flex gap-2">
            <span>{gameText.mod(r.item.rarity)}</span>
            {r.item.itemLevel !== undefined && <span>{gameText.mod(`iLvl ${r.item.itemLevel}`)}</span>}
            {r.item.corrupted && <span className="text-danger">{gameText.mod('Corrupted')}</span>}
          </div>
        </div>
        <button
          type="button"
          aria-pressed={tips}
          title={tips ? m.craft_tips_hide() : m.craft_tips_show()}
          onClick={() => setTips(!tips)}
          className="shrink-0 w-[22px] h-[22px] p-0 flex items-center justify-center rounded-full text-[11px] font-bold leading-none focus-visible:ring-2 focus-visible:ring-accent"
          style={{
            background: tips ? 'color-mix(in srgb, var(--accent) 13%, transparent)' : 'rgba(0,0,0,0.25)',
            border: tips ? '2px solid color-mix(in srgb, var(--accent) 55%, transparent)' : '2px solid var(--border)',
            color: tips ? 'var(--accent)' : 'var(--text-dim)',
          }}
        >
          ?
        </button>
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
        {tipLines.length > 0 && (
          <div data-testid="craft-tips" className="px-[14px] py-[6px] flex flex-col gap-[3px] border-b border-border">
            {tipLines.map(({ p, uses, text, danger }) => (
              <div
                key={p.currency.id}
                data-testid="picked-currency"
                className="flex items-start gap-[6px] text-[11px] leading-[1.35]"
              >
                <img
                  src={iconOf(p.currency, r.itemClass)}
                  alt=""
                  className="shrink-0 mt-[1px]"
                  style={{ width: 14, height: 14 }}
                />
                <div className="min-w-0">
                  <span className="font-semibold text-text">{shortName(p.currency.name, gameText)}</span>
                  {uses && (
                    <span data-testid="uses-material" className="text-text-dim">
                      {' · '}
                      {uses}.
                    </span>
                  )}
                  {danger && <span className="text-danger"> {danger}</span>}
                  {text && <span className="text-text-dim"> {text}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
        {rolls && <RollsSection rolls={rolls} />}
        {r.noneApplies && !divineOnly && <Message title={m.craft_none_applies()} />}

        {r.needsMark && (
          <div data-testid="reforge-hint" className="px-[14px] py-2 text-[11px] text-accent border-b border-border">
            {m.craft_mark_hint()}
          </div>
        )}

        {r.uniqueMods.length > 0 && !divineOnly && (
          <section className="px-[14px] py-2 border-b border-border">
            <span className="settings-section-title">{m.craft_unique_mods()}</span>
            {r.uniqueMods.map((mod) => (
              <div key={mod.lines.join('|')} className="text-[12px] text-text py-[2px]">
                {gameText.mod(mod.lines.join(' / '))}
              </div>
            ))}
          </section>
        )}

        {r.sides
          .filter((side) => !divineOnly && (side.slot.max > 0 || side.mods.length > 0))
          .map((side) => (
            <SideSection
              key={side.key}
              side={side}
              columns={columns}
              onMark={(index) => setMark((i) => (i === index ? undefined : index))}
            />
          ))}

        {r.enchants.length > 0 && (
          <section className="px-[14px] py-2 border-b border-border">
            <span className="settings-section-title">{m.craft_enchants()}</span>
            {r.enchants.map((f) => (
              <div key={f.type} className="text-[12px] text-text py-[2px]">
                {f.tiers[0] ? gameText.mod(f.tiers[0].text.replace(/\n/g, ' / ')) : f.type}
              </div>
            ))}
          </section>
        )}
        {r.picked.map(
          (p) =>
            p.outcome.options && (
              <section
                key={p.currency.id}
                data-testid={`options-${p.currency.id}`}
                className="px-[14px] py-2 border-b border-border"
              >
                <span className="settings-section-title">
                  {p.currency.id === 'alloy'
                    ? m.craft_alloys()
                    : p.currency.id === 'flux'
                      ? m.craft_fluxes()
                      : m.craft_essences()}
                </span>
                {p.outcome.options.map((o) => (
                  <div key={o.name + o.detail + o.text} className="flex items-start gap-2 text-[12px] py-[2px]">
                    <img src={o.icon} alt="" className="mt-[1px]" style={{ width: 16, height: 16 }} />
                    <span className="text-text-dim w-[120px] shrink-0 truncate" title={gameText.name(o.name)}>
                      {gameText
                        .name(o.name)
                        .replace(/Essence of (the )?/, '')
                        .replace(/^The | (Alloy|Flux)$/g, '')}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-text">{gameText.mod(o.text.replace(/\n/g, ' / '))}</div>
                      {o.detail && <div className="text-[10px] text-text-dim">{gameText.mod(o.detail)}</div>}
                      {o.warning && <div className="text-[10px] text-danger">{gameText.mod(o.warning)}</div>}
                    </div>
                  </div>
                ))}
              </section>
            ),
        )}

        <ChanceNotes r={r} />
      </div>
    </div>
  )
}
