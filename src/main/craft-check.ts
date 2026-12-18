import type { PoeItem } from '@shared/types'

export interface CraftCheckDeps {
  /** Copies the hovered item (the one game action of this hotkey). */
  capture: () => Promise<PoeItem | null>
  /** Hands the item to the overlay's Craft view. */
  send: (item: PoeItem) => void
  showOverlay: () => void
}

/** The Craft Check app macro: copy the hovered item and open it in the Craft view. A failed
 *  copy still shows the overlay, whose "no item" notice the capture has already set. */
export function createCraftCheckHandler(deps: CraftCheckDeps): () => Promise<void> {
  let busy = false
  return async () => {
    if (busy) return
    busy = true
    try {
      const item = await deps.capture()
      if (item) deps.send(item)
      deps.showOverlay()
    } catch (err) {
      console.error('[craft-check] failed:', err)
    } finally {
      busy = false
    }
  }
}
