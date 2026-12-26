import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ ipcMain: { on: vi.fn() }, protocol: {}, screen: {} }))
vi.mock('./desktop', () => ({ getGameBounds: vi.fn() }))
vi.mock('./windowing', () => ({ registerSecondaryOverlay: vi.fn() }))
import { templeAnchor, templeFile } from './temple-solver'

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
