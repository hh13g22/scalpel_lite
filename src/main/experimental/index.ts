import type Store from 'electron-store'
import type { AppSettings } from '@shared/types'
import type { GameSwitchCoordinator, OverlayAttachStrategy } from './contracts'
import { stableGameSwitchCoordinator, stableOverlayStrategy } from './stable'

// PoE2-only build: no in-process game switching, so there is one strategy for both.
export function getGameSwitchCoordinator(_store: Store<AppSettings>): GameSwitchCoordinator {
  return stableGameSwitchCoordinator
}

export function getOverlayAttachStrategy(_store: Store<AppSettings>): OverlayAttachStrategy {
  return stableOverlayStrategy
}
