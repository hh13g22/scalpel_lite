// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_THRESHOLDS, gradeSearches } from '../../features/regex/map-grades'
import { MapGrades, refreshSavedGrades } from './MapGrades'
import { defaultSliceIcon } from '../../shared/radial-icons'

const saveRegexPreset = vi.fn(async () => [])
beforeEach(() => {
  localStorage.clear()
  saveRegexPreset.mockClear()
  ;(window as unknown as { api: Record<string, unknown> }).api = { saveRegexPreset }
})

describe('MapGrades', () => {
  it('saves one search per grade as a saved regex', async () => {
    render(<MapGrades radialMenu={undefined} update={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /save searches/i }))
    await waitFor(() => expect(saveRegexPreset).toHaveBeenCalledTimes(4))
    const want = gradeSearches(DEFAULT_THRESHOLDS)
    expect(saveRegexPreset).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'map-grade-b',
        name: 'Maps B+',
        generator: 'custom',
        regex: want.B,
        customRegex: want.B,
      }),
    )
    expect(saveRegexPreset).toHaveBeenCalledWith(expect.objectContaining({ id: 'map-grade-trash', regex: want.trash }))
  })

  it('uses the thresholds typed in', async () => {
    render(<MapGrades radialMenu={undefined} update={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('B Pack Size'), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: /save searches/i }))
    const b = gradeSearches({ ...DEFAULT_THRESHOLDS, b: { ...DEFAULT_THRESHOLDS.b, packSize: 30 } }).B
    await waitFor(() =>
      expect(saveRegexPreset).toHaveBeenCalledWith(expect.objectContaining({ id: 'map-grade-b', regex: b })),
    )
  })

  it('adds the grades to the radial menu once, keeping existing slices', async () => {
    const update = vi.fn()
    const existing = { id: 'rs-1', icon: 'Filter', label: 'Filter Check', action: { kind: 'filter' as const } }
    const already = {
      id: 'rs-2',
      icon: 'Search',
      label: 'Maps S',
      action: { kind: 'appmacro' as const, action: 'useSavedRegex', presetId: 'map-grade-s' },
    }
    render(<MapGrades radialMenu={{ slices: [existing, already], scale: 0.9 }} update={update} />)
    fireEvent.click(screen.getByRole('button', { name: /add to radial/i }))
    await waitFor(() => expect(update).toHaveBeenCalled())
    const [key, value] = update.mock.calls[0]
    expect(key).toBe('radialMenu')
    expect(value.scale).toBe(0.9)
    expect(value.slices.map((s: { label: string }) => s.label)).toEqual([
      'Filter Check',
      'Maps S',
      'Maps A+',
      'Maps B+',
      'Maps Trash',
    ])
    // A slice whose icon the user picked keeps it; new ones get their grade's icon.
    expect(value.slices.map((s: { icon: string }) => s.icon)).toEqual([
      'Filter',
      'Search',
      'GradeA',
      'GradeB',
      'Delete',
    ])
  })

  it('swaps the old icons on grade slices added earlier', async () => {
    const update = vi.fn()
    const action = { kind: 'appmacro' as const, action: 'useSavedRegex', presetId: 'map-grade-b' }
    const old = { id: 'rs-1', icon: defaultSliceIcon(action), label: 'Maps B+', action }
    render(<MapGrades radialMenu={{ slices: [old] }} update={update} />)
    fireEvent.click(screen.getByRole('button', { name: /add to radial/i }))
    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0][1].slices[0].icon).toBe('GradeB')
  })

  it('says which grades did not fit on a full radial menu', async () => {
    const update = vi.fn()
    const slices = Array.from({ length: 6 }, (_, i) => ({
      id: `rs-${i}`,
      icon: 'Filter',
      label: `Slice ${i}`,
      action: { kind: 'filter' as const },
    }))
    render(<MapGrades radialMenu={{ slices }} update={update} />)
    fireEvent.click(screen.getByRole('button', { name: /add to radial/i }))
    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0][1].slices.map((s: { label: string }) => s.label).slice(6)).toEqual([
      'Maps S',
      'Maps A+',
    ])
    expect(await screen.findByText(/Maps B\+, Maps Trash/)).toBeTruthy()
  })

  it('swaps the Trophy, Star and Check icons of the previous version for letters', async () => {
    const update = vi.fn()
    const action = { kind: 'appmacro' as const, action: 'useSavedRegex', presetId: 'map-grade-s' }
    render(
      <MapGrades radialMenu={{ slices: [{ id: 'rs-1', icon: 'Trophy', label: 'Maps S', action }] }} update={update} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add to radial/i }))
    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0][1].slices[0].icon).toBe('GradeS')
  })
})

describe('refreshSavedGrades', () => {
  const run = async (presets: { id: string; regex: string }[]) => {
    ;(window as unknown as { api: Record<string, unknown> }).api = {
      saveRegexPreset,
      getRegexPresets: async () => presets,
    }
    saveRegexPreset.mockClear()
    await refreshSavedGrades()
    return (saveRegexPreset.mock.calls as unknown as [{ id: string; regex: string }][]).map(([p]) => [p.id, p.regex])
  }

  it('brings searches saved by an older version up to date, once', async () => {
    const want = gradeSearches(DEFAULT_THRESHOLDS)
    expect(await run([{ id: 'map-grade-s', regex: '"!old"' }])).toEqual([['map-grade-s', want.S]])
    expect(await run([{ id: 'map-grade-s', regex: want.S }])).toEqual([])
  })

  it("keeps the user's thresholds and the search's language", async () => {
    const mine = { ...DEFAULT_THRESHOLDS, b: { ...DEFAULT_THRESHOLDS.b, rarity: 22 } }
    localStorage.setItem('scalpel:map-grades-3', JSON.stringify(mine))
    expect(await run([{ id: 'map-grade-trash', regex: '"!物品稀有度"' }])).toEqual([
      ['map-grade-trash', gradeSearches(mine, 'zh').trash],
    ])
  })

  it('drops the old defaults an earlier version stored, but keeps what the user had changed', async () => {
    const old = {
      s: { rarity: 45, monsterRarity: 0, packSize: 0 },
      a: { rarity: 25, monsterRarity: 40, packSize: 25 },
      b: { rarity: 10, monsterRarity: 20, packSize: 12 },
      trash: 30,
    }
    localStorage.setItem('scalpel:map-grades-2', JSON.stringify(old))
    const want = gradeSearches({ ...DEFAULT_THRESHOLDS, s: { ...DEFAULT_THRESHOLDS.s, rarity: 45 } })
    expect(
      await run([
        { id: 'map-grade-s', regex: '"!old"' },
        { id: 'map-grade-a', regex: '"!old"' },
      ]),
    ).toEqual([
      ['map-grade-s', want.S],
      ['map-grade-a', want.A],
    ])
  })

  it('leaves hand-edited, deleted and other searches alone', async () => {
    localStorage.setItem('scalpel:map-grades-saved', JSON.stringify({ 'map-grade-s': '"!old"' }))
    expect(
      await run([
        { id: 'map-grade-s', regex: '"my own"' },
        { id: 'other', regex: 'x' },
      ]),
    ).toEqual([])
  })
})
