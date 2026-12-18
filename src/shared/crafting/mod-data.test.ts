import { describe, expect, it } from 'vitest'
import { modData } from './mod-data'

describe('crafting mod data', () => {
  it('loads the trimmed PoE2 data with real weights', () => {
    expect(modData.weights?.source).toBe('poe2db')
    expect(modData.mods.length).toBeGreaterThan(2000)
    expect('fr' in modData).toBe(false)
    expect('trade' in modData).toBe(false)
    expect(modData.bases['Desolate Crossbow']).toBeDefined()
  })
})
