// What Scalpel adds to the bundled Temple Solver: the clear-out planner, the snake's anti-brick rules (from
// Fubgun's patch 1.0 guide) and "can I get there this turn". Only board logic here; the screens are in
// temple-solver-modes.mjs. src/main/temple-solver.ts serves this file as scalpel-rules.mjs.
import {
  adj,
  adjustTiers,
  atlasRules,
  atziriDoor,
  canExtendFrom,
  chainFor,
  coord,
  eligible,
  linked,
  markSpentUpgrades,
  options,
  place,
  possibleDraws,
  reachable,
  royalAtRisk,
} from './temple-solver/engine.mjs'
import { looseTiles } from './temple-solver/connections.mjs'
import { matches } from './temple-solver/layouts.mjs'
import { offered, restricted, rooms } from './temple-solver/rooms.mjs'
import { chamber, holdsCard } from './temple-solver/sacrifice.mjs'
import { bossRoute, doorsNeed, rushPlan } from './temple-solver/rush.mjs'

const ENTRANCE = 76
/** Fubgun: a temple loses about this share of its rooms and Paths each run, dead ends first. */
const LOSS = 0.13

const at = (tiles) => tiles.map(coord).join(', ')
const isVault = (c) => restricted.includes(c?.id) && c.id !== 'access'
const isRoom = (c) => !!c && c.id !== 'path' && c.id !== 'architect' && !restricted.includes(c.id)

/** Royal Access is connected, but too few rooms are for its door to open: you'd lose it without the fight. */
const lockedOut = (board) =>
  doorsNeed(board) > 0 && reachable(board).has(board.findIndex((c) => c?.id === 'access'))

/** Anything joins a Path, but only a Synthflesh Lab joins a Flesh Surgeon: the fewer partners, the harder to go on. */
const HARD_TO_EXTEND = Object.fromEntries(
  Object.keys(rooms).map((id) => {
    const partners = offered.filter((k) => k !== 'path' && (rooms[id].links.includes(k) || rooms[k].links.includes(id)))
    return [id, id === 'path' ? 0 : 1 / Math.max(1, partners.length)]
  }),
)

/** How many empty tiles still have to be filled to connect each tile to the entrance. `weighted` adds how hard
 *  it is to build on from the rooms already there. */
function tilesNeeded(board, active = reachable(board), weighted = false) {
  const need = new Array(81).fill(Infinity)
  const queue = []
  for (const i of active) {
    need[i] = 0
    if (canExtendFrom(board[i])) queue.push(i)
  }
  // Touching Royal Access before Atziri's door is connected throws her fight away.
  const royal = active.has(atziriDoor) ? -1 : board.findIndex((c) => c?.id === 'access')
  while (queue.length) {
    const i = queue.shift()
    for (const j of adj[i]) {
      const next = need[i] + (board[j] ? 0 : 1) + (weighted && board[i] && !board[j] ? HARD_TO_EXTEND[board[i].id] : 0)
      if (next >= need[j] || (board[i] && board[j]) || (!board[j] && adj[j].includes(royal))) continue
      need[j] = next
      if (board[j] && !canExtendFrom(board[j])) continue
      queue.push(j)
    }
  }
  return need
}

/** The special rooms still standing, nearest first. They only go once you connect them and finish that run. */
export function vaultsLeft(board) {
  const need = tilesNeeded(board)
  return board
    .flatMap((c, i) => (isVault(c) ? [{ i, id: c.id, need: need[i] }] : []))
    .sort((a, b) => a.need - b.need)
}

const snakeOf = (board, state) =>
  chainFor(board, { ...state, rush: false, smithies: false, snake: true, phase: 'review', inventory: [] })

/** Rooms and Paths on tiles the snake needs for something else. */
export function snakeBlockers(board, state) {
  const { plan, core, adaptive } = snakeOf(board, state)
  // A long chain that isn't the solver's own layout is still a snake.
  if (adaptive && core.size >= 15) return []
  return [...plan.route.keys()].filter((i) => {
    const c = board[i]
    if (!c || c.id === 'architect' || matches(plan, board, i)) return false
    return c.id !== 'path' || !plan.road.includes(i)
  })
}

export const isClean = (board, state) => !vaultsLeft(board).length && !snakeBlockers(board, state).length

/** The clear-out turn: the fewest cards that connect the most special rooms and open the way to the bosses. */
export function clearPlan(board, hand, state) {
  const { cap } = atlasRules(state)
  const vaults = board.flatMap((c, i) => (isVault(c) ? [i] : []))
  const atRisk = royalAtRisk(board)
  function cost(b, active, moves) {
    const need = tilesNeeded(b, active, true)
    const route = bossRoute(b)
    // The last steps to a goal count most, so cards finish the nearest one before starting on the next.
    const distance = (n) => 3 - 3 / (1 + n)
    const boss = route.ready ? 0 : distance(route.gaps.length + Number(!!route.detour))
    // Each card you place is one more tile to get rid of.
    return vaults.reduce((sum, i) => sum + distance(need[i]), (route.stage === 'atziri' ? 3 : 1.5) * boss) + 0.15 * moves
  }
  const active = reachable(board)
  const start = { board, active, moves: [], left: hand.map((_, i) => i), cost: cost(board, active, 0) }
  let best = start
  let beam = [start]
  // The solver's own route finder is better at the long way to a boss; the cards it leaves over go to the rooms.
  const rush = rushPlan(board, hand, [], cap, { skipReroll: true })
  if (rush.route.ready && rush.moves.length && !royalAtRisk(rush.board) && !lockedOut(rush.board)) {
    const connected = reachable(rush.board)
    const total = cost(rush.board, connected, rush.moves.length)
    beam.push({ board: rush.board, active: connected, moves: rush.moves, left: rush.skipped, cost: total })
    if (total < best.cost) best = beam[1]
  }
  while (beam.some((s) => s.left.length)) {
    const next = new Map()
    for (const s of beam) {
      const need = tilesNeeded(s.board, s.active)
      const tried = new Set()
      for (const index of s.left) {
        const card = hand[index]
        const kind = card.id + ':' + card.mask
        if (tried.has(kind)) continue
        tried.add(kind)
        for (const [i, near] of options(s.board, s.active)) {
          if (need[i] !== 1 || !eligible(s.board, i, card, near, s.active)) continue
          const b = place(s.board, i, card, cap)
          const connected = reachable(b)
          if (!connected.has(i) || [...s.active].some((j) => !connected.has(j))) continue
          if ((!atRisk && royalAtRisk(b, connected)) || (lockedOut(b) && !lockedOut(board))) continue
          const moves = [...s.moves, { index, i }]
          const key = moves
            .map((m) => hand[m.index].id + hand[m.index].mask + '@' + m.i)
            .sort()
            .join()
          if (next.has(key)) continue
          const left = s.left.filter((n) => n !== index)
          next.set(key, { board: b, active: connected, moves, left, cost: cost(b, connected, moves.length) })
        }
      }
    }
    // ponytail: a beam of 10 can miss a clever order; widen it if a turn looks wrong.
    beam = [...next.values()].sort((a, b) => a.cost - b.cost).slice(0, 10)
    if (beam.length && beam[0].cost < best.cost - 1e-9) best = beam[0]
  }
  const { moves, left } = best
  const plan = { cards: hand, moves, spend: [], skipped: left, reroll: false }
  const cut = holdsCard(state, best.board) ? clearSacrifice(best.board, state) : null
  const after = cut?.board ?? best.board
  const sacrifice = cut && { i: cut.i, card: best.board[cut.i] }
  return { ...plan, board: after, route: bossRoute(after), ...(sacrifice ? { sacrifice } : {}) }
}

/** The best tile to give up to a Sacrifice Room card while clearing out: in the snake's way first, then a dead end. */
export function clearSacrifice(board, state) {
  const active = reachable(board)
  const altar = board.findIndex((c, i) => c?.id === 'sacrifice' && active.has(i))
  const blockers = snakeBlockers(board, state)
  const { cap } = atlasRules(state)
  let best = null
  for (const i of looseTiles(board, active)) {
    if (i === altar || restricted.includes(board[i].id) || (state.unoffered ?? []).includes(i)) continue
    const without = board.slice()
    without[i] = null
    const b = adjustTiers(board, without, cap)
    if (b[altar].t < 3) b[altar] = { ...b[altar], t: b[altar].t + 1 }
    if (royalAtRisk(b)) continue
    const score = 2 * Number(blockers.includes(i)) + Number(board[i].id !== 'path')
    if (score > (best?.score ?? -1)) best = { i, board: b, score }
  }
  return best
}

/** Plays the plan's cards on the given tiles, then gives up `cut` to the Sacrifice Room card if there is one.
 *  A card marked `after` goes on the tile that frees. Null when the game wouldn't take one of them there. */
export function playMoves(board, plan, moves, spend, inventory, state, cut) {
  const { cap } = atlasRules(state)
  const late = moves.filter((m) => m.after)
  const isLate = ({ i }) => late.some((m) => m.i === i)
  let b = markSpentUpgrades(board) // As the solver does before it plans, or tiers come out different.
  function play(list, medallions) {
    for (const { index, i } of list) {
      const active = reachable(b)
      const near = adj[i].filter((j) => active.has(j))
      if (!eligible(b, i, plan.cards[index], near, active)) return false
      b = place(b, i, plan.cards[index], cap)
    }
    for (const { n, i } of medallions) {
      const next = b.slice()
      if (inventory[n] === 'upgrade') next[i] = { ...b[i], t: Math.min(cap, b[i].t + 1), upgraded: true }
      if (inventory[n] === 'lock') next[i] = { ...b[i], locked: true }
      b = adjustTiers(b, next, cap)
    }
    return true
  }
  const early = spend.filter((m) => !isLate(m))
  if (!play(late.length ? moves.filter((m) => !m.after) : moves, early)) return null
  if (cut === undefined) return b
  const altar = chamber(b)
  if (altar < 0 || !looseTiles(b, reachable(b)).includes(cut)) return null
  b = adjustTiers(b, b.with(cut, null), cap)
  if (b[altar].t < 3) b = place(b, altar, { ...b[altar], t: b[altar].t + 1 }, cap)
  return play(late, spend.filter(isLate)) ? b : null
}

/** Whether the boss can be reached with `board` (after this turn's cards), and if not, what is missing. */
export function reach(board) {
  const { stage, target, tiles, gaps, ready } = bossRoute(board)
  const boss = stage === 'atziri' ? 'Atziri' : 'the Architect'
  if (stage === 'missing') return { status: 'missing', boss }
  if (!tiles.length) return { status: 'blocked', boss, target }
  const need = doorsNeed(board)
  if (ready) return { status: need ? 'room' : 'ready', boss, target, need }
  const active = reachable(board)
  const next = gaps.filter((i) => adj[i].some((j) => active.has(j)))
  const fits = possibleDraws.filter((card) =>
    next.some((i) =>
      eligible(
        board,
        i,
        card,
        adj[i].filter((j) => active.has(j)),
        active,
      ),
    ),
  )
  return { status: 'short', boss, target, gaps, next, fits: fits.map((c) => rooms[c.id].name) }
}

/** Rooms on a loop: the chain touches itself, so its middle can be destroyed. The Paths the layout uses as
 *  scaffolding don't count, nor do two Legion Barracks around one Spymaster. */
export function loopTiles(board, state) {
  const { plan, adaptive } = snakeOf(board, state)
  const active = reachable(board)
  const inChain = (i) =>
    active.has(i) &&
    i !== ENTRANCE &&
    board[i].id !== 'architect' &&
    !restricted.includes(board[i].id) &&
    !(board[i].id === 'path' && (adaptive || plan.road.includes(i)))
  const links = (i) => linked(board, i).filter(inChain)
  const loop = new Set()
  for (const i of active) {
    if (!inChain(i)) continue
    for (const j of links(i)) {
      if (j < i) continue
      // Still joined without this link? Then the link closes a loop: collect the shortest way round.
      const from = new Map([[i, -1]])
      for (const [k] of from) {
        if (k === j) break
        for (const next of links(k)) if (!from.has(next) && !(k === i && next === j)) from.set(next, k)
      }
      if (!from.has(j)) continue
      const ring = []
      for (let k = j; k >= 0; k = from.get(k)) ring.push(k)
      const ids = ring.map((k) => board[k].id)
      if (ids.filter((id) => id !== 'path').length < 3) continue
      if (ring.length === 4 && ids.includes('spymaster') && ids.filter((id) => id === 'legion').length > 1) continue
      for (const k of ring) loop.add(k)
    }
  }
  return [...loop].sort((a, b) => a - b)
}

/** Fubgun's rules for not bricking a snake, checked against a board. Worst first. */
export function snakeProblems(board, state) {
  const problems = []
  const add = (id, level, title, detail, tiles = []) => problems.push({ id, level, title, detail, tiles })
  const p = snakeOf(board, state)
  const active = reachable(board)
  const boss = board.findIndex((c) => c?.id === 'architect')

  const loop = loopTiles(board, state)
  if (loop.length)
    add(
      'loop',
      'danger',
      'The snake touches itself at ' + at(loop.slice(0, 6)) + (loop.length > 6 ? '…' : ''),
      'A loop lets the game destroy rooms in the middle of the chain. Once that happens in game it can’t be repaired, so keep these rooms apart.',
      loop,
    )
  const labs = [...active].filter((i) => board[i].id === 'alchemy' && board[i].t >= 3)
  if (labs.length)
    add(
      'alchemy',
      'danger',
      'Tier III Alchemy Lab at ' + at(labs),
      'Don’t take its reward: the room turns into a Path and breaks the chain. Never use Quipolatl on an Alchemy Lab.',
      labs,
    )
  if (active.has(boss) && !p.anchored && !p.relocating && (p.adaptive || boss === p.plan.anchor))
    add(
      'architect',
      'danger',
      'The Architect is connected too early',
      'Join him only when the whole chain is finished. Don’t kill him, and don’t build more rooms next to him at ' +
        coord(boss) +
        '.',
      [boss],
    )
  const vaults = vaultsLeft(board).map((v) => v.i)
  const misplaced = snakeBlockers(board, state).filter((i) => isRoom(board[i]))
  if (vaults.length || misplaced.length) {
    const parts = [
      vaults.length && vaults.length + (vaults.length === 1 ? ' special room' : ' special rooms'),
      misplaced.length && misplaced.length + (misplaced.length === 1 ? ' misplaced room' : ' misplaced rooms'),
    ].filter(Boolean)
    add(
      'clean',
      'warn',
      'Not a clean board: ' + parts.join(' and '),
      'The snake needs these tiles: ' + at([...vaults, ...misplaced]) + '. Clear them out before you build.',
      [...vaults, ...misplaced],
    )
  }
  if (!state.atlasReady)
    add(
      'atlas',
      'warn',
      'Finish the Temple Atlas points first',
      'You earn them by killing Atziri, and each kill breaks most of the temple. Rush her now, build the snake after.',
    )
  if (p.core.size >= 5 && !p.anchored) {
    const total = active.size - 1
    const loss = Math.ceil(total * LOSS)
    const spare = [...active].filter(
      (i) => i !== ENTRANCE && i !== boss && !p.core.has(i) && !board[i].locked && !restricted.includes(board[i].id),
    ).length
    if (spare < loss) {
      const spots = [...options(board, active).keys()].filter(
        (i) =>
          !p.plan.route.has(i) &&
          !p.plan.landing.has(i) &&
          !adj[i].some((j) => p.core.has(j)) &&
          adj[i].some((j) => active.has(j) && board[j].id === 'path'),
      )
      add(
        'fodder',
        'warn',
        'Too few spare rooms: ' + spare + ' of about ' + loss,
        'Each run destroys about 13% of the temple, spare rooms and Paths first. Add ' +
          (loss - spare) +
          ' more that don’t touch the snake' +
          (spots.length ? ', for example at ' + at(spots.slice(0, 3)) : '') +
          '.',
      )
    }
  }
  return problems
}
