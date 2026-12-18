// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { GITHUB_REPO_URL } from '@shared/endpoints'
import { UpdateAvailableBanner } from './update-banners'

const onDownload = vi.fn()
const onRestart = vi.fn()
const props = { version: '1.0.5-rc2', progress: null, ready: false, onDownload, onRestart }

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

it.each([
  { platform: 'win32', progress: null, ready: false },
  { platform: 'win32', progress: 50, ready: true },
  { platform: 'linux', progress: null, ready: false },
] as const)('only notifies, never downloads or installs: %j', (state) => {
  const openExternal = vi.fn()
  window.api = { openExternal } as unknown as typeof window.api
  render(<UpdateAvailableBanner {...props} {...state} />)
  expect(screen.getByText(/1.0.5-rc2/)).toBeInTheDocument()
  expect(screen.getByText(/Claude Code/)).toBeInTheDocument()
  expect(screen.getAllByRole('button')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'View release' }))
  expect(openExternal).toHaveBeenCalledWith(`${GITHUB_REPO_URL}/releases/tag/v1.0.5-rc2`)
  expect(onDownload).not.toHaveBeenCalled()
  expect(onRestart).not.toHaveBeenCalled()
})
