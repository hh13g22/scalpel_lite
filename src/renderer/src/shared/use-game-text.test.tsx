// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { _resetLocaleForTests, bootstrapLocaleSync, LocaleProvider, setAppLocale } from './locale'
import { useGameText } from './use-game-text'

function Probe(): JSX.Element {
  const text = useGameText()
  return (
    <span data-testid="probe">
      {text.name('Headhunter')} | {text.mod('+64(40-60) to maximum Life')}
    </span>
  )
}

beforeEach(() => {
  _resetLocaleForTests()
  bootstrapLocaleSync()
  ;(window as unknown as { api: unknown }).api = {
    getSettings: vi.fn(async () => ({})),
    setSetting: vi.fn(async () => {}),
    onSettingUpdated: vi.fn(() => () => {}),
  }
})

describe('useGameText', () => {
  it('leaves English as it is', () => {
    render(
      <LocaleProvider>
        <Probe />
      </LocaleProvider>,
    )
    expect(screen.getByTestId('probe').textContent).toBe('Headhunter | +64(40-60) to maximum Life')
  })

  it('shows the official Chinese once Chinese menus are picked', async () => {
    render(
      <LocaleProvider>
        <Probe />
      </LocaleProvider>,
    )
    act(() => setAppLocale('zh'))
    // The Chinese data is a large file: the default 1s isn't enough on a busy PC.
    expect(await screen.findByText('猎首 | +64 (40-60) 生命上限', undefined, { timeout: 4000 })).toBeTruthy()
  })
})
