import { looseTiles, needsAnchor } from './connections.mjs'
import {
  adj,
  adjustTiers,
  atlasRules,
  eligible,
  farmWorth,
  linked,
  lowersTier,
  options,
  place,
  playMoves,
  reachable,
  royalAtRisk,
  tile,
} from './engine.mjs'
import { layoutWorth } from './planner.mjs'
import { restricted } from './rooms.mjs'
import { bossRoute, roadWorth } from './rush.mjs'
import { fits, layoutStatus } from './target.mjs'

const highestTier = 3
const untouchable = new Set(['architect', 'sacrifice', ...restricted])

export const chamber = (board, active = reachable(board)) =>
  board.findIndex((c, i) => c?.id === 'sacrifice' && active.has(i))

function raised(board, altar, cap) {
  const c = board[altar]
  return c.t < highestTier ? place(board, altar, { ...c, t: c.t + 1 }, cap) : board
}

function emptied(board, i, cap) {
  const next = board.slice()
  next[i] = null
  return adjustTiers(board, next, cap)
}

const cleared = (board, i, altar, cap) => raised(emptied(board, i, cap), altar, cap)

function fitsAt(board, i, card) {
  const active = reachable(board)
  const near = adj[i].filter((j) => active.has(j))
  return near.length > 0 && eligible(board, i, card, near, active)
}

function withoutMove(state, { board, cards, spend }, { i }, others, cap) {
  const replay = playMoves(state, cards, others)
  const boosted = spend.some(({ n }) => ['upgrade', 'lock'].includes(state.inventory[n]))
  if (!replay || !boosted) return replay
  const rest = emptied(board, i, cap)
  return rest.every((c, j) => c?.id === replay[j]?.id) ? rest : null
}

function unusedRooms(state, plan, cap) {
  const { board, cards, moves } = plan
  const waiting = (index) => moves.every((m) => m.index !== index)
  const left = [...cards.keys()].filter(waiting).map((index) => ({ index, moves, board }))
  const spares = moves.flatMap((m) => {
    const others = moves.filter((x) => x !== m)
    const rest = m.side && withoutMove(state, plan, m, others, cap)
    return rest ? [{ index: m.index, moves: others, board: rest }] : []
  })
  return [...left, ...spares].filter(({ index }) => !needsAnchor(cards[index].id))
}

function layoutJudge(state, plan, layout, rules, raises) {
  const { board, cards } = plan
  const { cells } = layout
  const { landing } = layoutStatus(board, cells)
  const worth = layoutWorth(board, layout, rules)
  const now = worth(board)
  const lift = (next) => worth(next) - now
  const unused = plan.reroll ? [] : unusedRooms(state, plan, rules.cap)
  const loose = (rest, i) => rest === board || looseTiles(rest, reachable(rest)).includes(i)
  const fill = (i) => unused.find(({ index, board: rest }) => cards[index].id === cells[i] && loose(rest, i))
  return {
    lift,
    fill,
    gain(next, i) {
      if (lowersTier(board, next)) return 0
      const card = fill(i) && cards[fill(i).index]
      return lift(card && fitsAt(next, i, card) ? place(next, i, card, rules.cap) : next)
    },
    spare: (i) => !fits(board, cells, i) && (!!cells[i] || (raises && board[i].id === 'path')),
    open: (i) => !cells[i] && !landing.has(i),
  }
}

function judge(state, plan, layout, rules, raises) {
  if (state.rush) return roadWorth(plan.board, raises)
  if (layout) return layoutJudge(state, plan, layout, rules, raises)
  return farmWorth(plan.board, state.farm, rules)
}

function keepUpgrade(state, plan, altar, cap) {
  const { board, spend } = plan
  const paid = spend.find(({ n, i }) => i === altar && state.inventory[n] === 'upgrade')
  if (!paid || board[altar].t !== highestTier) return plan
  const { id, t, mask, locked } = board[altar]
  const lowered = adjustTiers(board, board.with(altar, { ...tile(id, t - 1, mask), locked }), cap)
  return { ...plan, board: lowered, spend: spend.filter((s) => s !== paid) }
}

function inTheWay(board, altar, unoffered, { spare, gain }, cap) {
  let best = null
  for (const i of looseTiles(board, reachable(board))) {
    if (untouchable.has(board[i].id) || unoffered.includes(i) || !spare(i)) continue
    const next = cleared(board, i, altar, cap)
    if (royalAtRisk(next)) continue
    const worth = gain(next, i)
    if (worth > (best?.worth ?? 0)) best = { i, board: next, worth }
  }
  return best
}

function throwaway(plan, altar, { lift, open, roomsOnly }, cap) {
  const { board, cards } = plan
  const next = raised(board, altar, cap)
  const worth = plan.reroll || next === board ? 0 : lift(next)
  if (worth <= 0) return null
  const active = reachable(board)
  const room = (index) => cards[index].id !== 'path'
  const free = (i) => adj[i].filter((j) => !board[j]).length
  const spots = [...options(board, active)].sort(([i], [j]) => free(i) - free(j))
  const leftover = plan.skipped.filter((index) => !roomsOnly || room(index))
  for (const index of leftover.sort((a, b) => room(b) - room(a)))
    for (const [i, near] of spots) {
      if (!eligible(board, i, cards[index], near, active)) continue
      const placed = place(board, i, cards[index], cap)
      const unchanged = placed[i].id === cards[index].id && placed.every((c, j) => j === i || c === board[j])
      if (unchanged && linked(placed, i).length === 1 && open(i, placed)) return { i, index, board: next, worth }
    }
  return null
}

function listedLast(state, { cards, moves }, own) {
  const { index, i } = own
  const reordered = [...moves.filter((m) => m !== own), { index, i, spare: true }]
  return playMoves(state, cards, reordered) ? reordered : moves
}

export const holdsCard = (state, board) =>
  chamber(board) >= 0 && (state.sacrifice || !state.board.some((c) => c?.id === 'sacrifice'))

export function giveUp(state, solved, layout) {
  const altar = chamber(solved.board)
  if (!holdsCard(state, solved.board) || royalAtRisk(solved.board)) return solved
  const rules = atlasRules(state)
  const plan = keepUpgrade(state, solved, altar, rules.cap)
  const { board, moves } = plan
  const view = judge(state, plan, layout, rules, board[altar].t < highestTier)
  const cut = inTheWay(board, altar, state.unoffered, view, rules.cap)
  const thrown = state.unoffered.length ? null : throwaway(plan, altar, view, rules.cap)
  if (!cut && !thrown) return solved
  const others = (index) => plan.skipped.filter((n) => n !== index)
  if (thrown && thrown.worth > (cut?.worth ?? 0)) {
    const { i, index } = thrown
    return {
      ...plan,
      board: thrown.board,
      moves: [...moves, { index, i, spare: true }],
      skipped: others(index),
      sacrifice: { i, card: plan.cards[index] },
    }
  }
  const { i } = cut
  const next = { ...plan, board: cut.board, sacrifice: { i, card: board[i] } }
  if (plan.route) next.route = bossRoute(cut.board)
  const own = moves.find((m) => m.i === i)
  if (own) return { ...next, moves: listedLast(state, plan, own) }
  const fill = view.fill?.(i)
  const freed = fill && cleared(fill.board, i, altar, rules.cap)
  if (!fill || !fitsAt(freed, i, plan.cards[fill.index])) return next
  const { index } = fill
  const { id, t, mask, source } = plan.cards[index]
  const filled = place(freed, i, tile(id, t, mask), rules.cap)
  if (lowersTier(board.with(i, null), filled)) return next
  const spend = plan.spend.filter(({ n }) => n + 1 !== source)
  return {
    ...next,
    board: filled,
    moves: [...fill.moves, { index, i, after: true }],
    skipped: others(index),
    spend: source ? [...spend, { n: source - 1, i }] : spend,
  }
}
