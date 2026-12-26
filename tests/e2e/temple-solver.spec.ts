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
    await expect(solver.getByText('Match your temple')).toBeVisible()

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

    // Scalpel's look follows the theme and font size, and the board survives the switch.
    const look = () => {
      const solve = document.querySelector('.primary')
      return solve && [getComputedStyle(solve).backgroundColor, getComputedStyle(solve).fontSize].join(' ')
    }
    const now = () => page.frames().find((f) => f.url().startsWith('scalpel-temple:'))
    expect(await frame.evaluate(look)).toBe('rgb(200, 169, 110) 12px')
    const main = scalpel.app.windows().find((w) => w !== page && !w.url().includes('snap'))!
    await main.evaluate(() => window.api.setSetting('themeId', 'flashbang'))
    await main.evaluate(() => window.api.setSetting('fontScale', 1.25))
    await expect
      .poll(() =>
        now()
          ?.evaluate(look)
          .catch(() => null),
      )
      .toBe('rgb(31, 111, 235) 15px')
    await expect(solver.getByText('22 / 81 tiles')).toBeVisible()

    await page.getByRole('button', { name: 'Snake strategy' }).click()
    await expect(page.getByRole('dialog', { name: 'Snake strategy' })).toContainText('Juatalotli')
  } finally {
    await scalpel.cleanup()
  }
})
