import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const capture = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({
  ipcMain: { on: vi.fn() },
  nativeImage: { createFromBitmap: () => ({ toPNG: () => Buffer.from('png') }) },
  protocol: {},
  screen: {},
}))
vi.mock('./screen-capture/capture', () => ({ captureGameWindowResult: capture }))
vi.mock('./desktop', () => ({ getGameBounds: vi.fn() }))
vi.mock('./windowing', () => ({ registerSecondaryOverlay: vi.fn() }))
import { getGameBounds } from './desktop'
import { fromPage, shootGame, templeAnchor, templeFile } from './temple-solver'

const ROOT = join(__dirname, '../renderer/public/temple-solver')

describe('templeFile', () => {
  it('serves plain files from the solver folder only', () => {
    expect(templeFile('scalpel-temple://solver/index.html')).toBe('index.html')
    expect(templeFile('scalpel-temple://solver/assets/IconArmoury.webp')).toBe('assets/IconArmoury.webp')
    for (const bad of [
      '',
      '..%2F..%2Fconfig.png',
      '../../main/index.mjs',
      'other/x.png',
      'assets/..%5C..%5Cx.png',
      'LICENSE',
      'x.exe',
    ])
      expect(templeFile(`scalpel-temple://solver/${bad}`), bad).toBeNull()
  })

  it('covers every file the solver ships and imports', () => {
    const files = [...readdirSync(ROOT), ...readdirSync(join(ROOT, 'assets')).map((f) => `assets/${f}`)]
    for (const f of files.filter((f) => f !== 'LICENSE' && f !== 'assets'))
      expect(templeFile(`scalpel-temple://solver/${f}`), f).toBe(f)
    for (const f of files.filter((f) => f.endsWith('.mjs'))) {
      const source = readFileSync(join(ROOT, f), 'utf8')
      for (const [, dep] of source.matchAll(/(?:from|import|import\(|URL\()\s*'\.\/([^']+)'/g))
        expect(existsSync(join(ROOT, dep)), `${f} -> ${dep}`).toBe(true)
    }
  })
})

describe('Scalpel’s additions', () => {
  it('import only files the page can load', () => {
    for (const name of ['rules', 'modes', 'drag']) {
      const source = fromPage(readFileSync(join(ROOT, `../temple-solver-${name}.mjs`), 'utf8'))
      for (const [, dep] of source.matchAll(/from\s*'\.\/([^']+)'/g)) {
        expect(templeFile(`scalpel-temple://solver/${dep}`), dep).toBe(dep)
        const onDisk = dep.startsWith('scalpel-') ? `../${dep.replace('scalpel-', 'temple-solver-')}` : dep
        expect(existsSync(join(ROOT, onDisk)), `${name} -> ${dep}`).toBe(true)
      }
    }
  })
})

describe('shootGame', () => {
  it('returns the picture, or why there is none', async () => {
    expect(await shootGame()).toBe('bounds')
    expect(capture).not.toHaveBeenCalled()
    vi.mocked(getGameBounds).mockReturnValue({ x: 0, y: 0, width: 1920, height: 1080 })
    capture.mockResolvedValue({ frame: null, failure: 'geometry' })
    expect(await shootGame()).toBe('geometry')
    capture.mockResolvedValue({ frame: { data: Buffer.alloc(4), width: 1, height: 1 } })
    expect(await shootGame()).toEqual(Buffer.from('png'))
  })
})

describe('templeAnchor', () => {
  it.each([
    [1366, 768],
    [1536, 864],
    [1920, 1080],
    [2560, 1440],
    [3440, 1440],
    [3840, 2160],
  ])('fits and centres on %ix%i with the full layout', (width, height) => {
    const a = templeAnchor({ width, height })
    expect(a.fracW * width).toBeGreaterThan(800)
    expect(a.fracX * 2 + a.fracW).toBeCloseTo(1)
    expect(a.fracY * 2 + a.fracH).toBeCloseTo(1)
    expect(a.fracX).toBeGreaterThan(0)
    expect(a.fracY).toBeGreaterThan(0)
    if (height >= 1080) expect(a.fracH * height).toBeGreaterThanOrEqual(940)
  })
})
