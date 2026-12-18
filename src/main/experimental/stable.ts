import type { GameVariant } from '@shared/types'
import type { GameSwitchCoordinator, OverlayAttachStrategy } from './contracts'
import { createOverlayWindow, getOverlayAttachedVersion } from '../overlay'
import { getEffectiveSettings, getProfileById } from '../profiles/profile-settings'
import { applySetting } from '../settings-write'

export const stableGameSwitchCoordinator: GameSwitchCoordinator = {
  // PoE2-only build: there is no other game to switch to.
  requestGameSwitch: async () => {},
  applyProfileSwitch: async (store, id, _restartIfNeeded, sender) => {
    const profile = getProfileById(id)
    if (!profile) return { ok: false as const, error: 'Profile not found' }
    if (profile.gameVariant !== 2) return { ok: false as const, error: 'Only Path of Exile 2 profiles are supported' }
    applySetting(store, 'activeProfileId', id, sender)
    return { ok: true as const, settings: getEffectiveSettings(store) }
  },
}

export const stableOverlayStrategy: OverlayAttachStrategy = {
  createInitialOverlay: (version: GameVariant) => createOverlayWindow(version),
  retargetForGame: () => {},
  getOverlayAttachedVersion,
}
