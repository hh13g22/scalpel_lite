import { expect, test } from '@playwright/test'
import { launchScalpelE2E } from './helpers/electron'

const PROBE = (): Promise<string> =>
  fetch('https://example.com/').then(
    () => 'reached',
    () => 'blocked',
  )

test('the radial menu opens the bundled Temple Solver, which solves a turn and explains the snake', async () => {
  const action = { kind: 'appmacro', action: 'toggleTempleSolver' }
  const slices = [{ id: 'temple', icon: 'Pyramid', label: 'Temple Solver', action }]
  const scalpel = await launchScalpelE2E({ seedConfig: { onboardingCompleted: true, radialMenu: { slices } } })
  try {
    await scalpel.app.evaluate(({ ipcMain }) => void ipcMain.emit('radial:fire', {}, 'temple'))
    // The drag guide's window opens alongside it, in either order.
    const find = () => scalpel.app.windows().find((w) => w.url().includes('temple-solver.html'))
    await expect.poll(() => !!find()).toBe(true)
    const page = find()!
    const solver = page.frameLocator('iframe')
    await expect(solver.getByRole('heading', { name: 'Temple Solver' })).toBeVisible()

    // Room for the full layout, not the solver's phone one.
    const frame = page.frames().find((f) => f.url().startsWith('scalpel-temple:'))!
    expect(await frame.evaluate(() => innerWidth > 800 && innerHeight > 760)).toBe(true)

    for (const act of ['demo', 'load:demo', 'lock', 'solve'])
      await solver.locator(`[data-act="${act}"]`).first().click()
    await expect(solver.getByText('Place in this order')).toBeVisible({ timeout: 10_000 })

    // Progress can be saved, and nothing leaves the PC or reaches Scalpel's own API.
    expect(await frame.evaluate(() => (localStorage.setItem('probe', '1'), localStorage.getItem('probe')))).toBe('1')
    expect(await frame.evaluate(PROBE)).toBe('blocked')
    expect(await frame.evaluate(() => 'api' in window)).toBe(false)

    await page.getByRole('button', { name: 'Snake strategy' }).click()
    await expect(page.getByRole('dialog', { name: 'Snake strategy' })).toContainText('Juatalotli')
  } finally {
    await scalpel.cleanup()
  }
})
