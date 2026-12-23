import { Fragment, useState } from 'react'
import { m } from '@shared/paraglide/messages.js'
import { RADIAL_MAX_SLICES, type RadialAction, type RadialMenuSettings } from '@shared/contracts/radial'
import type { AppSettings, RegexPreset } from '@shared/types'
import {
  DEFAULT_THRESHOLDS,
  type Grade,
  type GradeThresholds,
  gradeSearches,
  type Reward,
} from '../../features/regex/map-grades'
import { usePersistedJSON } from '../../features/regex/mapmods-helpers'
import { useCurrentLocale } from '../../shared/locale'
import { newSliceId } from '../../features/settings/tabs/radial/seed'
import { defaultSliceIcon } from '../../shared/radial-icons'
import { TextInput } from '../primitives/TextInput'

const GRADES: { grade: Grade; id: string; name: string; color: string; icon: string }[] = [
  { grade: 'S', id: 'map-grade-s', name: 'Maps S', color: '#e8b64c', icon: 'GradeS' },
  { grade: 'A', id: 'map-grade-a', name: 'Maps A+', color: '#6ccf6c', icon: 'GradeA' },
  { grade: 'B', id: 'map-grade-b', name: 'Maps B+', color: '#5aa7e8', icon: 'GradeB' },
  { grade: 'trash', id: 'map-grade-trash', name: 'Maps Trash', color: '#c05050', icon: 'Delete' },
]

const OLD_ICONS = [defaultSliceIcon({ kind: 'appmacro', action: 'useSavedRegex' }), 'Trophy', 'Star', 'CheckOne']

interface Props {
  radialMenu: RadialMenuSettings | undefined
  update: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void
}

const THRESHOLDS_KEY = 'scalpel:map-grades-3'
/** Thresholds from before Item Rarity decided the grade, and their defaults then. The page stored the
 *  defaults as soon as it was opened, so only values that differ from them were the user's choice. */
const OLD_THRESHOLDS_KEY = 'scalpel:map-grades-2'
const OLD_DEFAULTS: GradeThresholds = {
  s: { rarity: 40, monsterRarity: 0, packSize: 0 },
  a: { rarity: 25, monsterRarity: 40, packSize: 25 },
  b: { rarity: 10, monsterRarity: 20, packSize: 12 },
}
/** The search text last saved per grade id: tells an untouched saved search from one the user edited. */
const SAVED_KEY = 'scalpel:map-grades-saved'

const readJSON = <T,>(key: string, fallback: T): T => {
  const raw = localStorage.getItem(key)
  return raw ? (JSON.parse(raw) as T) : fallback
}

function storedThresholds(): GradeThresholds {
  const old = readJSON<GradeThresholds>(OLD_THRESHOLDS_KEY, OLD_DEFAULTS)
  const row = (k: 's' | 'a' | 'b'): Reward => {
    const kept = Object.entries(old[k]).filter(([line, v]) => v !== OLD_DEFAULTS[k][line as keyof Reward])
    return { ...DEFAULT_THRESHOLDS[k], ...Object.fromEntries(kept) }
  }
  return readJSON(THRESHOLDS_KEY, { s: row('s'), a: row('a'), b: row('b') })
}

async function saveSearches(searches: Record<Grade, string>, grades = GRADES): Promise<void> {
  const saved = readJSON<Record<string, string>>(SAVED_KEY, {})
  for (const g of grades) {
    const regex = searches[g.grade]
    const preset: RegexPreset = {
      id: g.id,
      name: g.name,
      color: g.color,
      generator: 'custom',
      customRegex: regex,
      regex,
      avoid: [],
      want: [],
      wantMode: 'any',
      qualifiers: {},
      nightmare: false,
    }
    await window.api.saveRegexPreset(preset)
    saved[g.id] = regex
  }
  localStorage.setItem(SAVED_KEY, JSON.stringify(saved))
}

/** Run at startup: the wheel types a saved copy of each search, so a new version's grading would
 *  otherwise wait for the user to press Save again. Searches edited or deleted by hand are left alone. */
export async function refreshSavedGrades(): Promise<void> {
  const presets = await window.api.getRegexPresets()
  const thresholds = storedThresholds()
  const saved = readJSON<Record<string, string>>(SAVED_KEY, {})
  for (const g of GRADES) {
    const preset = presets.find((p) => p.id === g.id)
    // No record: saved by a version that didn't keep one.
    if (!preset || (saved[g.id] !== undefined && saved[g.id] !== preset.regex)) continue
    const searches = gradeSearches(thresholds, /[\u4e00-\u9fff]/.test(preset.regex ?? '') ? 'zh' : 'en')
    if (preset.regex !== searches[g.grade]) await saveSearches(searches, [g])
  }
}

/** Saves a stash search per map grade (S, A+, B+, Trash) and can put them on the radial menu. */
export function MapGrades({ radialMenu, update }: Props): JSX.Element {
  const [t, setT] = usePersistedJSON<GradeThresholds>(THRESHOLDS_KEY, storedThresholds())
  const [saved, setSaved] = useState(false)
  const [unfit, setUnfit] = useState<string[]>([])
  // Chinese menus mean the Chinese game client, whose stash search needs Chinese text.
  const lang = useCurrentLocale() === 'zh' ? 'zh' : 'en'

  const save = async (): Promise<void> => {
    await saveSearches(gradeSearches(t, lang))
    setSaved(true)
  }

  // Saves first, so a new slice never points at a search that doesn't exist yet.
  const addToRadial = async (): Promise<void> => {
    await save()
    const gradeOf = (a: RadialAction) =>
      a.kind === 'appmacro' && a.action === 'useSavedRegex' ? GRADES.find((g) => g.id === a.presetId) : undefined
    // Slices added by earlier versions still show the plain saved-search icon or the old grade icons.
    const slices = (radialMenu?.slices ?? []).map((s) => {
      const g = gradeOf(s.action)
      return g && OLD_ICONS.includes(s.icon) ? { ...s, icon: g.icon } : s
    })
    const added = GRADES.filter((g) => !slices.some((s) => gradeOf(s.action) === g)).map((g) => {
      const action: RadialAction = { kind: 'appmacro', action: 'useSavedRegex', presetId: g.id }
      return { id: newSliceId(), icon: g.icon, label: g.name, action }
    })
    const room = Math.max(0, RADIAL_MAX_SLICES - slices.length)
    setUnfit(added.slice(room).map((s) => s.label))
    update('radialMenu', { ...radialMenu, slices: [...slices, ...added.slice(0, room)] })
  }

  const num = (label: string, value: number, set: (v: number) => void) => (
    <TextInput
      type="number"
      aria-label={label}
      min={0}
      max={300}
      value={value}
      onChange={(e) => {
        set(Math.max(0, Number(e.target.value) || 0))
        setSaved(false)
      }}
      style={{ width: 52 }}
    />
  )
  const REWARDS: [keyof Reward, string][] = [
    ['rarity', m.extras_map_grades_item_rarity()],
    ['monsterRarity', m.extras_map_grades_monster_rarity()],
    ['packSize', m.extras_map_grades_pack_size()],
  ]
  const ROWS: ['s' | 'a' | 'b', string][] = [
    ['s', 'S'],
    ['a', 'A'],
    ['b', 'B'],
  ]

  return (
    <div className="flex flex-col gap-2">
      <span className="text-[11px] text-text-dim">{m.extras_map_grades_rarity()}</span>
      <div className="grid grid-cols-[16px_repeat(3,auto)] gap-x-3 gap-y-1 items-center self-start text-[11px]">
        <span />
        {REWARDS.map(([k, label]) => (
          <span key={k} className="text-text-dim">
            {label} %
          </span>
        ))}
        {ROWS.map(([row, label]) => (
          <Fragment key={row}>
            <span className="font-semibold">{label}</span>
            {REWARDS.map(([k, name]) => (
              <span key={k}>
                {num(`${label} ${name}`, t[row][k], (v) => setT({ ...t, [row]: { ...t[row], [k]: v } }))}
              </span>
            ))}
          </Fragment>
        ))}
      </div>
      <span className="text-[11px] text-text-dim">{m.extras_map_grades_c()}</span>
      <div className="flex gap-2">
        <button onClick={() => void save()} className="text-[11px] text-accent self-start px-3 py-1.5">
          {m.extras_map_grades_save()}
        </button>
        <button
          onClick={() => void addToRadial()}
          className="text-[11px] text-text-dim hover:text-text self-start px-3 py-1.5"
        >
          {m.extras_map_grades_radial()}
        </button>
      </div>
      {saved && <span className="text-[11px] text-text-dim">{m.extras_map_grades_saved()}</span>}
      {unfit.length > 0 && (
        <span className="text-[11px] text-danger">
          {m.extras_map_grades_full({ max: RADIAL_MAX_SLICES, names: unfit.join(', ') })}
        </span>
      )}
    </div>
  )
}
