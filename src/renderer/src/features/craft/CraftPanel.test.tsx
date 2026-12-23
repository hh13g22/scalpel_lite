// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { PoeItem } from '@shared/types'
import rareCrossbow from '@shared/crafting/__fixtures__/rare-crossbow.txt?raw'
import divineOrb from '@shared/crafting/__fixtures__/currency-divine.txt?raw'
import rareGloves from '@shared/crafting/__fixtures__/rare-gloves.txt?raw'
import rareHelmet from '@shared/crafting/__fixtures__/rare-helmet.txt?raw'
import uniqueBelt from '@shared/crafting/__fixtures__/unique-belt.txt?raw'
import { CraftPanel } from './CraftPanel'

const asItem = (text: string) => ({ originalItemText: text }) as PoeItem

beforeEach(() => localStorage.clear())

describe('CraftPanel', () => {
  it('asks for an item when none was copied', () => {
    render(<CraftPanel item={null} />)
    expect(screen.getByText('Copy an item to see what currencies can add')).toBeTruthy()
  })

  it('shows both sides with Exalted Orb chances by default', () => {
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    expect(screen.getByText('2/3', { selector: '[data-side="prefixes"] *' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Exalted/, pressed: true })).toBeTruthy()
    expect(screen.getByText('9.2 %')).toBeTruthy()
  })

  it('adds a chance column per currency when a second one is picked', () => {
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    fireEvent.click(screen.getByRole('button', { name: /Chaos/ }))
    expect(screen.getAllByText('Replaces or removes existing mods').length).toBe(2)
    const prefixes = document.querySelector('[data-side="prefixes"]') as HTMLElement
    const headers = [...prefixes.querySelectorAll('[data-testid="chance-header"]')].map((h) => h.textContent)
    expect(headers).toEqual(['Exalted', 'Chaos'])
  })

  it('keeps the pick for the next item', () => {
    const { unmount } = render(<CraftPanel item={asItem(rareCrossbow)} />)
    fireEvent.click(screen.getByRole('button', { name: /Chaos/ }))
    unmount()
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    expect(screen.getByRole('button', { name: /Chaos/, pressed: true })).toBeTruthy()
  })

  it("leaves out a kept pick that can't work on a full item when the other pick can", () => {
    localStorage.setItem('craft:selection', JSON.stringify({ currencies: ['exalted', 'desecrate'], grades: {} }))
    const { unmount } = render(<CraftPanel item={asItem(rareGloves)} />)
    const tips = screen.getByTestId('craft-tips').textContent
    expect(tips).toMatch(/Item is full: replaces one of your 6 modifiers/)
    expect(tips).not.toMatch(/No free affix/)
    unmount()
    // Both are back for an item that has room.
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    expect(screen.getByRole('button', { name: /Exalted/, pressed: true })).toBeTruthy()
  })

  it('lists alloys and fluxes with what each does, and shared omens once', () => {
    localStorage.setItem('craft:selection', JSON.stringify({ currencies: ['essence', 'alloy'], grades: {} }))
    const { unmount } = render(<CraftPanel item={asItem(rareGloves)} />)
    expect(screen.getByTestId('options-essence')).toBeTruthy()
    expect(screen.getByTestId('options-alloy').textContent).toMatch(/Prismatic.*Penetrates.*removes 1 of 3 prefix/)
    expect(screen.getAllByRole('button', { name: /Sinistral Crystallisation/ })).toHaveLength(1)
    unmount()
    localStorage.setItem('craft:selection', JSON.stringify({ currencies: ['flux'], grades: {} }))
    render(<CraftPanel item={asItem(rareGloves)} />)
    expect(screen.getByTestId('options-flux').textContent).toMatch(/Void.*Chaos Resistance.*Replaces your Fire/)
  })

  it('asks for the advanced copy when affix headers are missing', () => {
    const simple = rareCrossbow
      .split(/\r?\n/)
      .filter((l) => !l.startsWith('{'))
      .join('\n')
    render(<CraftPanel item={asItem(simple)} />)
    expect(screen.getByText(/advanced copy \(Ctrl\+Alt\+C\)/)).toBeTruthy()
  })

  it('shows a unique without empty affix sections', () => {
    render(<CraftPanel item={asItem(uniqueBelt)} />)
    expect(screen.getByText('Unique modifiers')).toBeTruthy()
    expect(document.querySelector('[data-side]')).toBeNull()
  })

  it('says currency cannot be crafted', () => {
    render(<CraftPanel item={asItem(divineOrb)} />)
    expect(screen.getByText(/have no prefixes or suffixes to craft/)).toBeTruthy()
  })

  it('colours the header with the rarity', () => {
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    expect(screen.getByTestId('craft-header').style.color).toBe('rgb(255, 255, 119)')
  })

  it('shows currencies as icons named for screen readers', () => {
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    const exalted = screen.getByRole('button', { name: 'Exalted Orb', pressed: true })
    expect(exalted.textContent).toBe('')
  })

  it('keeps two currencies at most, replacing the oldest', () => {
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Chaos Orb' }))
    fireEvent.click(screen.getByRole('button', { name: 'Orb of Annulment' }))
    const pressed = screen.getAllByRole('button', { pressed: true }).map((b) => b.getAttribute('aria-label'))
    expect(pressed).toContain('Chaos Orb')
    expect(pressed).toContain('Orb of Annulment')
    expect(pressed).not.toContain('Exalted Orb')
  })

  it('hides the currency tips on request and remembers it', () => {
    const { unmount } = render(<CraftPanel item={asItem(rareCrossbow)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Chaos Orb' }))
    expect(screen.getByTestId('craft-tips').textContent).toMatch(/Removes one of your 4 modifiers/)
    fireEvent.click(screen.getByTitle('Hide currency tips'))
    expect(screen.queryByTestId('craft-tips')).toBeNull()
    unmount()
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    expect(screen.queryByTestId('craft-tips')).toBeNull()
    expect(screen.getByTitle('Show currency tips')).toBeTruthy()
  })

  it('shows omens and materials as icons until picked', () => {
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    const omen = screen.getByRole('button', { name: 'Omen of Greater Exaltation' })
    expect(omen.textContent).toBe('')
    fireEvent.click(omen)
    expect(screen.getByRole('button', { name: /Greater Exaltation/, pressed: true }).textContent).toContain(
      'Greater Exaltation',
    )
  })

  it('keeps unusable currencies hoverable but ignores clicks', () => {
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    const transmute = screen.getByRole('button', { name: 'Orb of Transmutation' })
    expect(transmute.getAttribute('aria-disabled')).toBe('true')
    expect(transmute.title).toMatch(/Orb of Transmutation/)
    fireEvent.click(transmute)
    expect(transmute.getAttribute('aria-pressed')).toBe('false')
  })

  it('names Conquerors of Wraeclast reforging by the materials for the item', () => {
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    fireEvent.click(screen.getByRole('button', { name: /^Reforging/ }))
    for (const name of ['Crimson Iron', 'Sanguine Iron', 'Sovereign Iron', 'Bloodvial of Komaki'])
      expect(screen.getByRole('button', { name })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Bloodvial of Komaki' }))
    expect(screen.getByTestId('uses-material').textContent).toContain('Bloodvial of Komaki')
  })

  it('reforges the modifier line that was clicked', () => {
    const { rerender } = render(<CraftPanel item={asItem(rareHelmet)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Exalted Orb' }))
    fireEvent.click(screen.getByRole('button', { name: /^Reforging/ }))
    expect(screen.getByTestId('reforge-hint')).toBeTruthy()
    const life = () => screen.getByRole('button', { name: /\+115\(100-119\) to maximum Life/ })
    const adds = (side: string) => document.querySelectorAll(`[data-side="${side}"] [title^="T"]`).length
    fireEvent.click(life())
    expect(life().getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByTestId('reforge-hint')).toBeNull()
    expect(adds('prefixes')).toBeGreaterThan(0)
    expect(adds('suffixes')).toBe(0)
    // Another line takes over, and clicking it again clears it.
    const crit = () => screen.getByRole('button', { name: /increased Critical Hit Chance/ })
    fireEvent.click(crit())
    expect(life().getAttribute('aria-pressed')).toBe('false')
    expect(adds('prefixes')).toBe(0)
    expect(adds('suffixes')).toBeGreaterThan(0)
    fireEvent.click(crit())
    expect(screen.getByTestId('reforge-hint')).toBeTruthy()
    // A mark belongs to its item.
    fireEvent.click(crit())
    rerender(<CraftPanel item={asItem(rareCrossbow)} />)
    expect(screen.getByTestId('reforge-hint')).toBeTruthy()
  })

  it('shows the Divine roll check instead of the affix lists when Divine is picked alone', () => {
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Exalted Orb' }))
    fireEvent.click(screen.getByRole('button', { name: 'Divine Orb' }))
    const rolls = screen.getByTestId('divine-rolls')
    expect(rolls.textContent).toMatch(/Average roll \d+ % · a Divine raises it/)
    expect(rolls.textContent).toContain('Perfect') // 35(28-35) Mana per enemy killed
    expect(document.querySelector('[data-side]')).toBeNull()
  })

  it('keeps the affix lists when Divine is compared with another currency', () => {
    render(<CraftPanel item={asItem(rareCrossbow)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Divine Orb' }))
    expect(screen.getByTestId('divine-rolls')).toBeTruthy()
    expect(document.querySelector('[data-side="prefixes"]')).toBeTruthy()
  })
})
