// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { PoeItem } from '@shared/types'
import rareCrossbow from '@shared/crafting/__fixtures__/rare-crossbow.txt?raw'
import divineOrb from '@shared/crafting/__fixtures__/currency-divine.txt?raw'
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
})
