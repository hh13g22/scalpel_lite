export { keyEventToAccelerator, prettyHotkey } from '@renderer/components/primitives/hotkey-utils'

export const APP_MACRO_DEFS = [
  { id: 'openSettings', label: 'Open Settings' },
  { id: 'openAudit', label: 'Open Audit' },
  { id: 'openRegex', label: 'Open Regex Tool' },
  { id: 'openWiki', label: 'Open Wiki' },
  { id: 'openPoeDb', label: 'Open PoEDB' },
  { id: 'craftCheck', label: 'Craft Check' },
  { id: 'pasteRegex', label: 'Paste Current Regex' },
  { id: 'useSavedRegex', label: 'Use Saved Regex' },
  { id: 'closeOverlay', label: 'Close Overlay' },
  { id: 'toggleRegexRemote', label: 'Toggle Regex Remote' },
  { id: 'toggleTempleSolver', label: 'Temple Solver' },
] as const

export function generateClientCategoryId(): string {
  return `cat-${Math.random().toString(36).slice(2, 10)}`
}
