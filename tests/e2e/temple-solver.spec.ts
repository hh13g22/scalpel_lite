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

    const press = (act: string) => solver.locator(`[data-act="${act}"]`).first().click()
    const tile = (i: number) => solver.locator(`[data-act="cell:${i}"]`)
    const drag = (act: string, to: number) => solver.locator(`.controls [data-act="${act}"]`).dragTo(tile(to))
    await press('demo')
    await press('load:demo')

    // Rooms drag onto the board, around it (swapping when the tile is taken), and never onto the entrance.
    await drag('brush:armoury', 0)
    await expect(tile(0)).toHaveAttribute('title', /^A1 · Armoury I/)
    await tile(0).dragTo(tile(2))
    await expect(tile(2)).toHaveAttribute('title', /^C1 · Armoury I/)
    await expect(tile(0)).toHaveAttribute('title', /^A1 · Empty/)
    await tile(2).dragTo(tile(33))
    await expect(tile(33)).toHaveAttribute('title', /^G4 · Armoury I/)
    await expect(tile(2)).toHaveAttribute('title', /^C1 · Treasure Vault/)
    await tile(2).dragTo(tile(76))
    await expect(tile(76)).toHaveAttribute('title', /^E9 · Path/)
    await drag('brush:path', 0)
    await solver.locator('[data-act="oriented:5"]').click()
    await expect(tile(0)).toHaveAttribute('title', /^A1 · Path/)

    // While planning, a click still adds a card and a drag still goes to the board.
    await press('lock')
    await press('offer:garrison')
    await expect(solver.locator('#hand')).toContainText('Room cards 7')
    await drag('offer:garrison', 1)
    await expect(tile(1)).toHaveAttribute('title', /^B1 · Garrison I/)
    await expect(solver.locator('#hand')).toContainText('Room cards 7')
    await tile(1).dragTo(tile(3))
    await expect(tile(3)).toHaveAttribute('title', /^D1 · Garrison I/)

    // One undo per drag, back to the example.
    for (let i = 0; i < 8; i++) await press('undo')
    await expect(solver.getByText('18 / 81 tiles')).toBeVisible()
    await press('lock')
    await press('solve')
    await expect(solver.getByText('Place in this order')).toBeVisible({ timeout: 10_000 })

    // One goal at a time; without the game, Read from game says so.
    const goal = (id: string) => solver.locator(`[data-act="aim:${id}"][role="switch"]`)
    await goal('clear').click()
    await expect(goal('clear')).toHaveAttribute('aria-checked', 'true')
    await expect(goal('snake')).toHaveAttribute('aria-checked', 'false')
    await goal('snake').click()
    await expect(goal('clear')).toHaveAttribute('aria-checked', 'false')
    await solver.locator('nav [data-act="game"]').click()
    await expect(solver.locator('#modal')).toContainText('No picture of the game')
    await solver.locator('#modal').press('Escape')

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
