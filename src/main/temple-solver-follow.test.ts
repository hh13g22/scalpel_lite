import { describe, expect, it } from 'vitest'
import * as follower from '../renderer/public/temple-solver-follow.mjs'
import * as engine from '../renderer/public/temple-solver/engine.mjs'
import * as solver from '../renderer/public/temple-solver/state.mjs'

// biome-ignore lint/suspicious/noExplicitAny: the solver's own objects have no types.
const follow: (state: object, plan: object | null, data: object, stage?: string) => any = follower.follow
type Tile = { id: string; t: number; mask: number }
type Board = (Tile | null)[]
const at = (name: string): number => 'ABCDEFGHI'.indexOf(name[0]) + 9 * (Number(name[1]) - 1)
const cards = (ids: string): Tile[] => ids.split(' ').map((id) => engine.tile(id))
const tray = (ids: string): object => ({ items: ids ? cards(ids) : [], partial: false })
const seen = (board: Board, extra: object = {}): object => ({
  board: Object.fromEntries(board.map((c, i) => [i, c && { id: c.id, t: c.t, mask: c.mask }])),
  uncertain: [],
  hidden: [],
  lit: [],
  hand: null,
  rewards: null,
  inventory: null,
  ...extra,
})
const without = (board: Board, ...names: string[]): Board => board.map((c, i) => (names.map(at).includes(i) ? null : c))

/** E9 up to the Architect at E3, with Royal Access beside the road and rooms enough to open his door. */
function start(hand: string): { board: Board; [key: string]: unknown } {
  const board: Board = Array(81).fill(null)
  for (const n of ['E9', 'E8', 'E7', 'E6', 'E5']) board[at(n)] = engine.tile('path')
  for (const n of ['D8', 'F8', 'D6']) board[at(n)] = engine.tile('garrison')
  board[at('E3')] = engine.tile('architect')
  return { ...solver.initial(), board, hand: cards(hand), phase: 'review', rush: true, snake: true, turn: 3 }
}

describe('Read from game', () => {
  it('follows a whole run: cards, the Architect’s console, his rewards, then the board that is left', () => {
    let state = start('path garrison')
    const plan = solver.planTurn(state)
    expect(plan.route.ready).toBe(true)

    // All cards placed: on to the run.
    let step = follow(state, plan, seen(plan.board, { hand: tray('') }))
    state = step.state
    expect(state.run).toMatchObject({ step: 'architect' })

    // His console: the rewards are solved at once.
    const lit = [at('F6'), at('G8')]
    step = follow(state, null, seen(plan.board, { rewards: tray('access reward'), lit }))
    state = step.state
    expect(state.encounter).toMatchObject({ review: true, tiles: lit })

    // Straight to the Temple Console after the run: two tiles gone, the Architect moved, five new cards.
    const rewards = { board: plan.board, moves: [], optional: [] }
    const after = without(plan.board, 'E3', 'D8', 'E5')
    after[at('C2')] = engine.tile('architect')
    step = follow(state, rewards, seen(after, { hand: tray('path path smithy armoury garrison') }))
    expect(step.lost.map(([i]: [number]) => engine.coord(i)).sort()).toEqual(expect.arrayContaining(['D8', 'E5']))
    // He moves every run; that isn't a loss.
    expect(step.lost.map(([, id]: [number, string]) => id)).not.toContain('architect')
    expect(step.state).toMatchObject({ phase: 'review', run: null, encounter: null, turn: 4 })
    expect(step.state.hand).toHaveLength(5)
    expect(step.state.board[at('C2')]).toMatchObject({ id: 'architect' })
    expect(step.state.board[at('D8')]).toBeNull()
  })

  it('reads the console without a click in between, and a new hand without any', () => {
    const state = start('path garrison')
    const plan = solver.planTurn(state)
    const console = seen(plan.board, { rewards: tray('reward'), lit: [at('F6')] })
    expect(follow(state, plan, console).state).toMatchObject({ turn: 4, encounter: { review: true } })
    const next = seen(without(plan.board, 'D8'), { hand: tray('smithy smithy path') })
    expect(follow(state, plan, next)).toMatchObject({ state: { turn: 4, phase: 'review', run: null } })
  })

  it('keeps the turn while you are still placing its cards', () => {
    const state = start('path garrison')
    const plan = solver.planTurn(state)
    const step = follow(state, plan, seen(state.board, { hand: tray('path garrison') }))
    expect(step.state).toMatchObject({ turn: 3, run: null, phase: 'review' })
  })

  it('doesn’t end a run on a picture from before it', () => {
    const state = start('path garrison')
    const plan = solver.planTurn(state)
    const running = { ...state, ...solver.recordPlan(state, plan) }
    const same = seen(plan.board, { hand: tray('smithy') })
    expect(follow(running, null, same)).toEqual({ same: true })
    // Exits that read differently don't prove anything either.
    const turned = plan.board.map((c: Tile | null, i: number) => (i === at('E6') && c ? { ...c, mask: 5 } : c))
    expect(follow(running, null, seen(turned, { hand: tray('smithy') }))).toEqual({ same: true })
    expect(follow(running, null, same, 'closed').state).toMatchObject({ run: null, turn: 4 })
    expect(follow(running, null, seen(plan.board))).toEqual({ same: true })
  })

  it('asks you to check what it can’t read, and to select a card when no tile is lit', () => {
    const state = start('path garrison')
    const plan = solver.planTurn(state)
    const running = { ...state, ...solver.recordPlan(state, plan) }
    const after = without(plan.board, 'D8')
    after[at('D6')] = engine.tile('golem')
    const blurry = seen(after, { hand: tray('smithy'), uncertain: [at('D6')] })
    expect(follow(running, null, blurry)).toMatchObject({
      matched: true,
      doubt: [at('D6')],
      state: { run: { step: 'update' } },
    })
    const unlit = follow(running, null, seen(plan.board, { rewards: tray('reward') }))
    expect(unlit.state.encounter.review).toBe(false)
    expect(unlit.note).toMatch(/Select a card/)
    expect(follow(state, plan, { board: null }).problem).toMatch(/No temple/)
  })

  // After a run the console has no cards until you have six crystals again.
  it.each([
    'his console wasn’t read',
    'rewards on screen',
    'rewards placed',
    'cards not read',
  ])('sees that the temple closed without new cards: %s', (from) => {
    const state = start('path garrison')
    const plan = solver.planTurn(state)
    const running = { ...state, ...solver.recordPlan(state, plan) }
    const console = seen(plan.board, { rewards: tray('reward'), lit: [at('F6')] })
    const rewarding = follow(running, null, console).state
    const kept = { board: plan.board, moves: [], optional: [] }
    const after = without(plan.board, 'E3', 'D8', 'E5')
    after[at('C2')] = engine.tile('architect')
    after[at('D6')] = engine.tile('path')
    const picture = seen(after, { uncertain: [at('C2'), at('F8')] })
    const step =
      from === 'cards not read'
        ? follow(state, plan, picture)
        : from === 'rewards on screen'
          ? follow(rewarding, kept, picture)
          : from === 'rewards placed'
            ? follow({ ...rewarding, ...solver.applyEncounter(rewarding, plan.board) }, null, picture)
            : follow(running, null, picture)
    expect(step).toMatchObject({
      moved: [at('E3'), at('C2')],
      state: { run: null, encounter: null, turn: 4, hand: [] },
    })
    expect(step.note).toMatch(/No new cards yet/)
    // Destroyed, and a room that is only a Path now.
    expect(step.lost).toEqual(
      expect.arrayContaining([
        [at('D8'), 'garrison', null],
        [at('E5'), 'path', null],
        [at('D6'), 'garrison', 'path'],
      ]),
    )
    expect(step.lost).toHaveLength(3)
  })

  it('asks where the Architect went when a tooltip covers him, and takes him from the next picture', () => {
    const state = start('path garrison')
    const plan = solver.planTurn(state)
    const running = { ...state, ...solver.recordPlan(state, plan) }
    const after = without(plan.board, 'E3')
    after[at('C2')] = engine.tile('architect')
    const cells = seen(after) as { board: Record<number, unknown>; hidden: number[] }
    delete cells.board[at('C2')]
    cells.hidden = [at('C2')]
    const step = follow(running, null, cells)
    expect(step).toMatchObject({ matched: true, state: { run: { step: 'update', architectDefeated: true } } })
    expect(step.doubt).toContain(at('C2'))
    expect(follow(step.state, null, seen(after))).toMatchObject({ moved: [at('E3'), at('C2')], state: { run: null } })
  })

  it('takes the board as it is when you placed other cards, and asks when it can’t tell', () => {
    const state = start('path garrison smithy')
    const plan = solver.planTurn(state)
    const first = plan.moves[0]
    const board = state.board.slice()
    board[first.i] = plan.cards[first.index]
    const picture = seen(board)
    expect(follow(state, plan, picture)).toEqual({ state, ask: true })
    expect(follow(state, plan, picture, 'open').state).toMatchObject({ turn: 4, run: {}, hand: [] })
    expect(follow(state, plan, picture, 'closed').state).toMatchObject({ turn: 4, run: null })
    // The mouse still on the tile you just filled: its card is gone from your hand.
    const left = (state.hand as Tile[]).filter((_, i) => i !== first.index)
    const covered = seen(board, { hand: { items: left, partial: false }, hidden: [first.i] }) as { board: object }
    delete (covered.board as Record<number, unknown>)[first.i]
    const step = follow(state, plan, covered)
    expect(step.state).toMatchObject({ turn: 3, run: null })
    expect(step.state.board[first.i]).toMatchObject({ id: board[first.i]?.id })
  })

  it('takes new cards when you had none, and a first picture, without asking', () => {
    const state = { ...start('path'), hand: [], phase: 'plan' }
    // The page plans ahead without cards too.
    const step = follow(state, solver.planTurn(state), seen(state.board, { hand: tray('path smithy golem') }))
    expect(step).toMatchObject({ state: { turn: 3, phase: 'review', run: null } })
    expect(step.state.hand).toHaveLength(3)
    const first = follow(solver.initial(), null, seen(state.board, { hand: tray('path smithy golem') }))
    expect(first).toMatchObject({ state: { turn: 1, phase: 'review', run: null } })
  })
  // The Architect's cards you didn't place stay in the Temple Console's list after you close the temple.
  it('doesn’t take his leftover cards in the Temple Console for his own console', () => {
    const lines = (text: string): Board => {
      const board: Board = Array(81).fill(null)
      for (const word of text.split(' ')) {
        const [name, id] = word.split(':')
        board[at(name)] = engine.tile(id)
      }
      return board
    }
    const road = 'E3 E4 E5 E6 E7 E8 E9'.replace(/\S+/g, '$&:path')
    const vaults = 'A1:gems A4:reward A6:uniques A9:augments H1:reward I3:reward I6:gems C3:access'
    const before = lines(`${road} ${vaults} G3:architect E2:armoury F3:garrison E1:alchemy D9:garrison F8:garrison F9:generator`)
    const after = lines(`${road} ${vaults} C2:architect E2:armoury F3:garrison F9:generator`)
    const picture = seen(after, { rewards: tray('gems uniques tablets reward tablets') })
    const run = { step: 'update', rewards: [], edits: {}, atziri: false, architectDefeated: true }
    const update = { ...solver.initial(), board: before, phase: 'plan', turn: 7, consoleUsed: true, run }
    // Also when you already moved him by hand, or never read his console.
    const byHand = { ...update, run: { ...run, edits: { [at('G3')]: null, [at('C2')]: engine.tile('architect') } } }
    const unread = { ...update, consoleUsed: false, run: { ...run, step: 'architect', architectDefeated: false } }
    for (const state of [update, byHand, unread]) {
      const step = follow(state, null, picture)
      expect(step.problem).toBeUndefined()
      expect(step.moved).toEqual([at('G3'), at('C2')])
      expect(step.lost.map(([i]: [number]) => engine.coord(i)).sort()).toEqual(['D9', 'E1', 'F8'])
      expect(step.state).toMatchObject({ run: null, encounter: null, consoleUsed: false, turn: 7, hand: [] })
      // Reading once more changes nothing: no new cards yet.
      const again = follow(step.state, solver.planTurn(step.state), picture)
      expect(again).toMatchObject({ state: { run: null, encounter: null, turn: 7 } })
      expect(again.note).toMatch(/No new cards yet/)
    }
    // Before you close it, his cards say nothing about the board.
    expect(follow(update, null, seen(before, { rewards: tray('tablets') }))).toEqual({ same: true })
  })
})
