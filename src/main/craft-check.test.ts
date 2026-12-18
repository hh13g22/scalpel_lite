import { describe, expect, it, vi } from 'vitest'
import type { PoeItem } from '@shared/types'
import { createCraftCheckHandler } from './craft-check'

const item = { baseType: 'Desolate Crossbow' } as PoeItem

describe('createCraftCheckHandler', () => {
  it('sends the copied item to the Craft view, then shows the overlay', async () => {
    const calls: string[] = []
    const send = vi.fn(() => calls.push('send'))
    const show = vi.fn(() => calls.push('show'))
    await createCraftCheckHandler({ capture: async () => item, send, showOverlay: show })()
    expect(send).toHaveBeenCalledWith(item)
    expect(calls).toEqual(['send', 'show'])
  })

  it('still shows the overlay (its "no item" notice) when nothing was copied', async () => {
    const send = vi.fn()
    const show = vi.fn()
    await createCraftCheckHandler({ capture: async () => null, send, showOverlay: show })()
    expect(send).not.toHaveBeenCalled()
    expect(show).toHaveBeenCalledOnce()
  })

  it('ignores a second press while a copy is in flight', async () => {
    let release: (value: PoeItem) => void = () => {}
    const capture = vi.fn(() => new Promise<PoeItem>((r) => (release = r)))
    const handler = createCraftCheckHandler({ capture, send: vi.fn(), showOverlay: vi.fn() })
    const first = handler()
    await handler()
    release(item)
    await first
    expect(capture).toHaveBeenCalledOnce()
  })
})
