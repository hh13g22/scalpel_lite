// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { PoeItem } from '@shared/types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PoeVersionProvider } from '../../shared/poe-version-context'
import { PriceCheck } from './PriceCheck'
import type { StatFilter } from './types'

const ITEM = {
  itemClass: 'Rings',
  rarity: 'Rare',
  name: 'Doom Loop',
  baseType: 'Ruby Ring',
  mapTier: 0,
  itemLevel: 84,
  quality: 0,
  sockets: '',
  linkedSockets: 0,
  armour: 0,
  evasion: 0,
  energyShield: 0,
  ward: 0,
  block: 0,
  reqStr: 0,
  reqDex: 0,
  reqInt: 0,
  corrupted: false,
  identified: true,
  mirrored: false,
  synthesised: false,
  fractured: false,
  transfigured: false,
  blighted: false,
  scourged: false,
  zanaMemory: false,
  implicitCount: 0,
  gemLevel: 0,
  stackSize: 0,
  influence: [],
  explicits: ['+80 to maximum Life', '+40% to Fire Resistance'],
  implicits: [],
  enchants: [],
  imbues: [],
} as PoeItem

const FILTERS: StatFilter[] = [
  {
    id: 'explicit.stat_life',
    text: '+80 to maximum Life',
    value: 80,
    min: 80,
    max: null,
    enabled: true,
    type: 'explicit',
  },
  {
    id: 'explicit.stat_fire',
    text: '+40% to Fire Resistance',
    value: 40,
    min: 40,
    max: null,
    enabled: true,
    type: 'explicit',
    learned: true,
  },
]

/** The preload's surface, stubbed the way .storybook/preview.tsx does: no-ops plus the few calls that need data. */
function stubApi() {
  const noop = () => {}
  const api = {
    onRateLimit: () => noop,
    onTradePenalty: () => noop,
    poeCheckAuth: async () => ({ loggedIn: false }),
    checkBulkItem: async () => false,
    exchangeDetails: async () => null,
    uniqueTracker: async () => null,
    getSettings: async () => ({ activeProfile: { league: 'Standard' } }),
    tradeSearch: vi.fn(async () => ({ total: 1, listings: [], queryId: 'Ab12cD', remainingIds: [] })),
    recordPrefObservation: noop,
    setLearnedPreference: noop,
    unsetLearnedPreference: noop,
    openExternal: vi.fn(),
  }
  vi.stubGlobal('api', api)
  return api
}

function renderPriceCheck(statFilters = FILTERS) {
  return render(
    <PoeVersionProvider version={1}>
      <PriceCheck
        item={ITEM}
        statFilters={statFilters}
        league="Standard"
        poeVersion={1}
        sessionId={1}
        learnedDecisions={{}}
        onClose={() => {}}
      />
    </PoeVersionProvider>,
  )
}

afterEach(() => {
  // Unmount first: PriceCheck records the session through window.api on the way out.
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('PriceCheck section chevrons', () => {
  it('collapses a section out of the search, keeps its label, and reopens it unticked', async () => {
    const api = stubApi()
    renderPriceCheck()
    await screen.findByRole('button', { name: 'Open in Trade' })
    const label = () => screen.getByRole('button', { name: /^Explicits/ })
    expect(label().getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(label())
    expect(label().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('+80 to maximum Life')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /^Search/ }))
    await act(async () => {})
    const sent = api.tradeSearch.mock.calls.at(-1) as unknown as [unknown, StatFilter[]]
    expect(sent[1].map((f) => f.enabled)).toEqual([false, false])

    fireEvent.click(label())
    expect(screen.getByText('+80 to maximum Life').previousElementSibling?.textContent).toBe('')
  })

  it('reopens collapsed sections from "more filters", still unticked', async () => {
    stubApi()
    renderPriceCheck()
    await screen.findByRole('button', { name: 'Open in Trade' })
    fireEvent.click(screen.getByRole('button', { name: /^Explicits/ }))
    fireEvent.click(screen.getByText('2 more filters'))
    expect(screen.getByText('+80 to maximum Life').previousElementSibling?.textContent).toBe('')
    expect(screen.getByRole('button', { name: /^Explicits/ }).getAttribute('aria-expanded')).toBe('true')
  })

  it('reopens a collapsed section when Reset ticks its rows', async () => {
    stubApi()
    renderPriceCheck()
    await screen.findByRole('button', { name: 'Open in Trade' })
    fireEvent.click(screen.getByRole('button', { name: /^Explicits/ }))
    fireEvent.click(screen.getByText('Reset'))
    expect(screen.getByText('+80 to maximum Life').previousElementSibling?.textContent).toBe('\u2713')
  })
})

describe('PriceCheck unused filters', () => {
  it('hides an unticked rune the same way after a search and after "hide unused"', async () => {
    stubApi()
    const rune = { ...FILTERS[0], id: 'rune.stat_res', text: '+12% to Cold Resistance', type: 'rune', enabled: false }
    renderPriceCheck([...FILTERS, rune])
    await screen.findByRole('button', { name: 'Open in Trade' })
    const runeRow = () => screen.queryByText('+12% to Cold Resistance')
    expect(runeRow()).toBeNull()

    fireEvent.click(screen.getByText('1 more filter'))
    expect(runeRow()).not.toBeNull()
    fireEvent.click(screen.getByText(/hide unused/i))
    expect(runeRow()).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /^Search/ }))
    await act(async () => {})
    expect(runeRow()).toBeNull()
  })
})

describe('PriceCheck Reset', () => {
  it('brings back rows that a search hid while they were unticked', async () => {
    stubApi()
    renderPriceCheck()
    await screen.findByRole('button', { name: 'Open in Trade' })
    fireEvent.click(screen.getByText('+80 to maximum Life'))
    fireEvent.click(screen.getByRole('button', { name: /^Search/ }))
    await act(async () => {})
    expect(screen.queryByText('+80 to maximum Life')).toBeNull()

    fireEvent.click(screen.getByText('Reset'))
    expect(screen.getByText('+80 to maximum Life').previousElementSibling?.textContent).toBe('\u2713')
  })

  it('reopens a collapsed section whose rows are unticked by default', async () => {
    stubApi()
    const rune = { ...FILTERS[0], id: 'rune.stat_res', text: '+12% to Cold Resistance', type: 'rune', enabled: false }
    renderPriceCheck([...FILTERS, rune])
    await screen.findByRole('button', { name: 'Open in Trade' })
    fireEvent.click(screen.getByText('1 more filter'))
    fireEvent.click(screen.getByRole('button', { name: /^Runes/ }))
    fireEvent.click(screen.getByText('+80 to maximum Life'))
    fireEvent.click(screen.getByText('Reset'))
    expect(screen.getByText('+12% to Cold Resistance')).not.toBeNull()
  })
})
