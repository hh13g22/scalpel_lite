import { app } from 'electron'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const MOCK_USER_DATA = vi.hoisted(() =>
  require('node:path').join(require('node:os').tmpdir(), `scalpel-updater-${Date.now()}`),
)
// IS_DEV is captured at module load and gates every destructive handler off.
vi.hoisted(() => {
  delete process.env.ELECTRON_RENDERER_URL
})

const HANDLERS = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())
const SPAWN = vi.hoisted(() => vi.fn(() => ({ unref: vi.fn() })))
const APP_EXIT = vi.hoisted(() => vi.fn())

vi.mock('node:child_process', () => ({ spawn: SPAWN, execSync: vi.fn() }))
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => MOCK_USER_DATA),
    getVersion: vi.fn(() => '1.0.2-rc4'),
    exit: APP_EXIT,
    relaunch: vi.fn(),
  },
  ipcMain: {
    handle: vi.fn((channel: string, fn: (...args: unknown[]) => unknown) => HANDLERS.set(channel, fn)),
    on: vi.fn(),
  },
}))
vi.mock('../diagnostics', () => ({ recordMainBreadcrumb: vi.fn(), registerDiagnosticProvider: vi.fn() }))
vi.mock('../hotkeys', () => ({ stopHotkeyListener: vi.fn() }))

import { initUpdater } from './updater'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const STAGING = join(MOCK_USER_DATA, 'update-staging')
const RESOURCES = join(MOCK_USER_DATA, 'resources')
const BAT_PATH = join(MOCK_USER_DATA, 'apply-update.bat')
const NATIVE = { 'electron-overlay-window': '4.1.0', 'uiohook-napi': '1.5.4' }

function stage({ installedNative = NATIVE }: { installedNative?: Record<string, string> } = {}): void {
  rmSync(MOCK_USER_DATA, { recursive: true, force: true })
  mkdirSync(STAGING, { recursive: true })
  mkdirSync(join(STAGING, 'app.asar.unpacked'), { recursive: true })
  mkdirSync(join(RESOURCES, 'app.asar.unpacked'), { recursive: true })
  writeFileSync(join(STAGING, 'app.asar.new'), 'asar bytes')
  writeFileSync(join(STAGING, 'manifest.pending.json'), JSON.stringify({ version: '1.0.2-rc5', nativeModules: NATIVE }))
  writeFileSync(
    join(MOCK_USER_DATA, 'install-manifest.json'),
    JSON.stringify({ version: '1.0.2-rc4', nativeModules: installedNative }),
  )
  // The handler derives the install layout from resourcesPath; point it at the temp tree
  // so the unpacked-dir comparison has something real to look at.
  ;(process as { resourcesPath?: string }).resourcesPath = RESOURCES
}

// This build never applies upstream releases (MANUAL_UPDATES_ONLY), on any platform.
describe.each(['win32', 'linux'] as const)('manual updates only (%s)', (platform) => {
  beforeEach(() => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue(platform)
    SPAWN.mockClear()
    APP_EXIT.mockClear()
    stage()
  })

  it('does not apply staged updates or exit the app', () => {
    HANDLERS.get('install-update')?.()
    expect(SPAWN).not.toHaveBeenCalled()
    expect(APP_EXIT).not.toHaveBeenCalled()
    expect(existsSync(BAT_PATH)).toBe(false)
    expect(existsSync(join(STAGING, 'app.asar.new'))).toBe(true)
  })

  it('still announces releases but refuses the in-app download', async () => {
    vi.useFakeTimers()
    const remote = {
      version: '1.0.2-rc5',
      electronVersion: process.versions.electron,
      nativeModules: NATIVE,
    }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          tag_name: 'v1.0.2-rc5',
          assets: [
            { name: 'manifest.json', browser_download_url: 'https://example.com/manifest.json' },
            { name: 'app.asar', browser_download_url: 'https://example.com/app.asar' },
          ],
        }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => remote })
    vi.stubGlobal('fetch', fetchMock)
    const send = vi.fn()
    const win = { isDestroyed: () => false, webContents: { send } }
    initUpdater([() => win as unknown as Electron.BrowserWindow], MOCK_USER_DATA, 'stable')
    await vi.advanceTimersByTimeAsync(5000)
    expect(send).toHaveBeenCalledWith('update-available', remote.version)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await HANDLERS.get('download-update')?.()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(SPAWN).not.toHaveBeenCalled()
  })
})

describe.each(['stable', 'beta', 'experimental'])('%s update version ordering', (channel) => {
  it.each([
    ['1.0.5-rc2', '1.0.4', false],
    ['1.0.5-rc2', '1.0.5-rc1', false],
    ['1.0.5-rc2', '1.0.5-rc2', false],
    ['1.0.5-rc2', '1.0.5-rc3', true],
    ['1.0.5-rc2', '1.0.5-rc10', true],
    ['1.0.5-rc10', '1.0.5-rc2', false],
    ['1.0.5-rc2', '1.0.5', true],
    ['1.0.5', '1.0.5-rc2', false],
    ['1.0.5-rc2', '1.0.6-rc1', true],
  ])('running %s, remote %s: notify=%s', async (running, remoteVersion, notify) => {
    vi.useFakeTimers()
    stage()
    vi.mocked(app.getVersion).mockReturnValue(running)
    const release = {
      tag_name: `v${remoteVersion}`,
      assets: [{ name: 'manifest.json', browser_download_url: 'https://example.com/manifest.json' }],
    }
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => (channel === 'stable' ? release : [release]) })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            version: remoteVersion,
            electronVersion: process.versions.electron,
            nativeModules: NATIVE,
          }),
        }),
    )
    // Each case represents a fresh app launch, with no pending update from another case.
    vi.resetModules()
    const { initUpdater: init } = await import('./updater')
    const send = vi.fn()
    const win = { isDestroyed: () => false, webContents: { send } }
    init([() => win as unknown as Electron.BrowserWindow], MOCK_USER_DATA, channel)
    await vi.advanceTimersByTimeAsync(5000)
    if (notify) {
      expect(send).toHaveBeenCalledWith('update-available', remoteVersion)
    } else {
      expect(send).not.toHaveBeenCalledWith('update-available', expect.anything())
    }
    expect(HANDLERS.get('get-update-state')?.()).toMatchObject({
      updateVersion: notify ? remoteVersion : null,
      updateReady: false,
    })
  })
})
