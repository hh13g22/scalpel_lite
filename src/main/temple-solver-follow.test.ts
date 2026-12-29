import { describe, expect, it } from 'vitest'
import * as follower from '../renderer/public/temple-solver-follow.mjs'
import * as engine from '../renderer/public/temple-solver/engine.mjs'
import * as solver from '../renderer/public/temple-solver/state.mjs'

// biome-ignore lint/suspicious/noExplicitAny: the solver's own objects have no types.
const follow: (state: object, plan: object | null, data: object, survived?: boolean) => any = follower.follow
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
    expect(follow(running, null, same, true).state).toMatchObject({ run: null, turn: 4 })
    // No cards in view: that isn't the Temple Console after the run.
    expect(follow(running, null, seen(plan.board)).problem).toMatch(/Close the temple/)
  })

  it('asks you to check what it can’t read, and to select a card when no tile is lit', () => {
    const state = start('path garrison')
    const plan = solver.planTurn(state)
    const running = { ...state, ...solver.recordPlan(state, plan) }
    const blurry = seen(without(plan.board, 'D8'), { hand: tray('smithy'), uncertain: [at('D6')] })
    expect(follow(running, null, blurry)).toMatchObject({ check: true, state: { run: { step: 'update' } } })
    const unlit = follow(running, null, seen(plan.board, { rewards: tray('reward') }))
    expect(unlit.state.encounter.review).toBe(false)
    expect(unlit.note).toMatch(/Select a card/)
    expect(follow(state, plan, { board: null }).problem).toMatch(/No temple/)
  })
})
