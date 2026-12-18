import { m } from '@shared/paraglide/messages.js'
import { usePersistedSet } from '../../features/regex/mapmods-helpers'

/** PoE2 1.0 campaign rewards worth +2 passive points each (24 total), from
 *  maxroll's 1.0 campaign guide cross-checked with Path of Building's quest data.
 *  ponytail: hand-kept list; re-check it when GGG changes the campaign. */
export const CAMPAIGN_POINT_REWARDS = [
  { id: 'a1-crowbell', act: 1, name: 'Crowbell', where: 'Hunting Grounds: kill' },
  { id: 'a1-lute', act: 1, name: "Una's Lute", where: 'Ogham Farmlands: give to Una' },
  { id: 'a2-kabala', act: 2, name: 'Kabala, Constrictor Queen', where: 'Keth: kill' },
  { id: 'a2-letter', act: 2, name: 'Final Letter', where: 'Deshar: give to Shambrin' },
  { id: 'a3-silverfist', act: 3, name: 'Mighty Silverfist', where: 'Jungle Ruins: kill' },
  { id: 'a3-heart', act: 3, name: 'Sacrificial Heart', where: 'Aggorat: sacrifice at the altar' },
  { id: 'a4-omniphobia', act: 4, name: 'Omniphobia (Dark Mists)', where: "Journey's End: kill" },
  { id: 'a4-yama', act: 4, name: 'Yama the White', where: 'Trial of the Ancestors: kill, then Hinekora' },
  { id: 'a5-thrax', act: 5, name: 'Thrax (Dear Veronica)', where: 'The Grand Arena: kill' },
  { id: 'a5-armando', act: 5, name: 'Armando, the Showman', where: 'Den of Pleasure: kill' },
  { id: 'a6-oriana', act: 6, name: 'Oriana, the Fractured', where: "Oriana's Dream: kill" },
  { id: 'a6-doryani', act: 6, name: 'Doryani', where: 'Ziggurat Refuge: talk after the campaign' },
] as const

const ACTS = [1, 2, 3, 4, 5, 6] as const

export function CampaignPoints(): JSX.Element {
  const [done, setDone] = usePersistedSet<string>('scalpel:campaign-points')
  const toggle = (id: string): void =>
    setDone((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const count = CAMPAIGN_POINT_REWARDS.filter((r) => done.has(r.id)).length

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span
          data-testid="campaign-points-total"
          className={`text-[13px] font-semibold ${count === CAMPAIGN_POINT_REWARDS.length ? 'text-accent' : ''}`}
        >
          {m.extras_campaign_total({ done: count * 2, total: CAMPAIGN_POINT_REWARDS.length * 2 })}
        </span>
        <button onClick={() => setDone(new Set())} className="text-[11px] text-text-dim hover:text-text px-2 py-1">
          {m.extras_campaign_reset()}
        </button>
      </div>
      {ACTS.map((act) => (
        <div key={act} className="flex flex-col gap-0.5">
          <span className="text-[10px] uppercase tracking-wide text-text-dim">Act {act}</span>
          {CAMPAIGN_POINT_REWARDS.filter((r) => r.act === act).map((r) => (
            <label
              key={r.id}
              className={`flex items-center gap-2 cursor-pointer text-[11px] ${done.has(r.id) ? 'opacity-45' : ''}`}
            >
              <input
                type="checkbox"
                checked={done.has(r.id)}
                onChange={() => toggle(r.id)}
                className="accent-[var(--accent)]"
              />
              <span className="font-semibold">{r.name}</span>
              <span className="text-text-dim truncate">{r.where}</span>
            </label>
          ))}
        </div>
      ))}
    </div>
  )
}
