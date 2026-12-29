import { describe, expect, it } from 'vitest'
// Plain scripts the solver page loads as they are.
import * as engine from '../renderer/public/temple-solver/engine.mjs'
import * as rules from '../renderer/public/temple-solver-rules.mjs'

type Tile = { id: string; t: number; mask: number }
type Board = (Tile | null)[]
const at = (name: string): number => 'ABCDEFGHI'.indexOf(name[0]) + 9 * (Number(name[1]) - 1)

/** "A1 gems, E4 path/15, F9 smithy:3" */
function layout(text: string): Board {
  const board: Board = new Array(81).fill(null)
  board[at('E9')] = engine.tile('path')
  for (const part of text.split(',').filter(Boolean)) {
    const [, where, id, t, mask] = part.trim().match(/^(\w\d) (\w+)(?::(\d))?(?:\/(\d+))?$/)!
    board[at(where)] = engine.tile(id, Number(t ?? 1), Number(mask ?? 15))
  }
  return board
}
const cards = (ids: string): Tile[] => ids.split(' ').map((id) => engine.tile(id))
const SNAKE = { snake: true, atlasReady: true }
const ids = (board: Board, state: object = SNAKE): string[] =>
  rules.snakeProblems(board, state).map((p: { id: string }) => p.id)

// A real temple, 28 Dec: seven special rooms, one Golem Works in the way, Atziri four tiles off.
const MESSY =
  'A1 gems, H1 reward, E2 architect, G3 access, I3 reward, A4 reward, D4 golem, E4 path, F4 path/10, E5 path, A6 uniques, ' +
  'E6 path, I6 gems, E7 path, E8 path, A9 augments, F9 smithy'

describe('clearing a temple out', () => {
  it('lists the special rooms nearest first', () => {
    const left = rules.vaultsLeft(layout(MESSY))
    expect(left.map((v: { i: number }) => engine.coord(v.i))).toHaveLength(7)
    expect(left[0]).toMatchObject({ i: at('A4'), need: 2 })
    expect(rules.isClean(layout(MESSY), SNAKE)).toBe(false)
    expect(rules.isClean(layout('E8 path'), SNAKE)).toBe(true)
  })

  it('connects the nearest special room, or Atziri when the cards stretch that far', () => {
    const board = layout(MESSY)
    const room = rules.clearPlan(board, cards('commander smithy armoury'), SNAKE)
    expect(room.moves.map((m: { i: number }) => engine.coord(m.i))).toEqual(['C4', 'B4'])
    expect(engine.reachable(room.board).has(at('A4'))).toBe(true)
    const boss = rules.clearPlan(board, cards('path path path path'), SNAKE)
    expect(rules.reach(boss.board)).toMatchObject({ status: 'ready', boss: 'Atziri' })
    expect(engine.royalAtRisk(boss.board)).toBe(false)
  })

  it('places nothing when no card brings anything closer, and stays quick', () => {
    expect(rules.clearPlan(layout('E8 path, A1 gems'), cards('commander'), SNAKE).moves).toEqual([])
    const started = performance.now()
    rules.clearPlan(layout(MESSY), cards('path path path garrison smithy armoury golem commander'), SNAKE)
    expect(performance.now() - started).toBeLessThan(1500)
  })

  it('gives up a dead end to a Sacrifice Room card, never a tile others hang on', () => {
    const board = layout('E8 path, E7 path, E6 sacrifice, D7 path')
    const cut = rules.clearSacrifice(board, SNAKE)!
    expect(engine.coord(cut.i)).toBe('D7')
    expect(cut.board[at('E6')].t).toBe(2)
  })
})

describe('reaching a boss', () => {
  it('says which tiles are still empty and what fits the next one', () => {
    const r = rules.reach(layout(MESSY))
    expect(r).toMatchObject({ status: 'short', boss: 'Atziri' })
    expect(r.gaps?.map(engine.coord)).toContain('E1')
    expect(r.fits).toContain('Path')
    expect(rules.reach(layout('E8 path, E7 architect')).status).toBe('ready')
    expect(rules.reach(layout('E8 path')).status).toBe('missing')
  })
})

describe('snake rules', () => {
  it('flags a chain that touches itself, but not the Spymaster pair', () => {
    const loop = 'E8 path, F8 armoury, G8 garrison, G7 commander, F7 garrison'
    expect(ids(layout(loop))).toContain('loop')
    expect(ids(layout('E8 path, F8 armoury, G8 garrison, G7 commander'))).not.toContain('loop')
    expect(ids(layout('E8 path, F8 armoury, G8 legion:2, G7 spymaster, F7 legion:2'))).not.toContain('loop')
  })

  it('never calls the solver’s own finished snake a loop', async () => {
    const { chooseLayout } = await import('../renderer/public/temple-solver/layouts.mjs')
    const { plan } = chooseLayout(layout('E8 path'), -1)!
    const board = layout('')
    for (const [i, id] of plan.route) board[i] = engine.tile(id, plan.legion.includes(i) ? 2 : 1)
    for (const i of plan.legion) board[i] = engine.tile('legion', 2)
    board[plan.anchor] = engine.tile('architect')
    expect(rules.loopTiles(board, SNAKE)).toEqual([])
  })

  it('warns about a messy board, missing Atlas points and a tier III Alchemy Lab', () => {
    expect(ids(layout(MESSY), { snake: true })).toEqual(expect.arrayContaining(['clean', 'atlas']))
    expect(ids(layout('E8 path, F8 armoury, G8 alchemy:3'))).toContain('alchemy')
    expect(ids(layout('E8 path'))).toEqual([])
  })

  it('counts spare rooms against the 13% a run destroys', () => {
    const chain = 'D9 golem, C9 smithy, B9 golem, A9 smithy, A8 golem, A7 smithy, A6 golem, A5 smithy'
    expect(ids(layout(chain))).toContain('fodder')
    expect(ids(layout(chain + ', E8 path, E7 path'))).not.toContain('fodder')
  })
})

describe('moving a planned card', () => {
  it('replays the plan with its sacrifice, and refuses a tile that would cut the road', () => {
    const board = layout('E8 path, E7 path, E6 sacrifice, D7 path')
    const plan = { cards: cards('garrison') }
    const moves = [{ index: 0, i: at('F7') }]
    const after = rules.playMoves(board, plan, moves, [], [], SNAKE, at('D7'))!
    expect(after[at('F7')]?.id).toBe('garrison')
    expect(after[at('D7')]).toBeNull()
    expect(after[at('E6')]?.t).toBe(2)
    expect(rules.playMoves(board, plan, moves, [], [], SNAKE, at('E7'))).toBeNull()
  })
})
