// "Read from game" for Scalpel's Temple Solver: works out from one picture where in the run you are, and moves the
// solver to that step. Only logic here; the screens are in temple-solver-modes.mjs. src/main/temple-solver.ts serves
// this file as scalpel-follow.mjs.
//
// The board decides, not the cards: after a run there are no new cards until you have six crystals. Only closing the
// temple takes tiles away, turns rooms into Paths or moves the Architect.
import { applyCapture, applyRewards } from './temple-solver/capture-state.mjs'
import { reachable, tile } from './temple-solver/engine.mjs'
import { architect, canUseConsole, newEncounter } from './temple-solver/encounters.mjs'
import { restricted } from './temple-solver/rooms.mjs'
import { bossRoute } from './temple-solver/rush.mjs'
import {
  applyEncounter,
  completeRun,
  leaveBoss,
  recordPlan,
  runLayout,
  skipFight,
  submitHand,
} from './temple-solver/state.mjs'

const entrance = 76
const cardsOf = (tray) => (tray?.items ?? []).filter((c) => c && c.id !== 'sacrificial').map((c) => c.id)

/** How many of these cards you didn't hold before. */
function newCards(before, after) {
  const left = before.map((c) => c.id)
  return after.filter((id) => !left.includes(id) || (left.splice(left.indexOf(id), 1), false)).length
}

/** The tiles the picture shows for certain. One that reads unsure but as what `expected` has there is fine. */
function look({ board, uncertain = [] }, expected) {
  const seen = { ...board }
  const sure = (i) => !uncertain.includes(i)
  const him = Object.keys(board).map(Number).filter((i) => board[i]?.id === 'architect')
  for (const i of uncertain) {
    const id = board[i]?.id
    const onlyHim = id === 'architect' && !him.some(sure) && him.length === 1
    if (!id || !(onlyHim || expected.some((b) => b?.[i]?.id === id))) delete seen[i]
  }
  return seen
}

/** What closing the temple did to `before`, as far as the picture shows. */
function losses(before, seen) {
  const boss = architect(before)
  const gone = before.flatMap((c, i) => {
    if (!c || i === entrance || i === boss || !Object.hasOwn(seen, i)) return []
    return !seen[i] || (seen[i].id === 'path' && c.id !== 'path') ? [i] : []
  })
  const now = Object.keys(seen).map(Number).find((i) => seen[i]?.id === 'architect')
  const left = boss >= 0 && Object.hasOwn(seen, boss) && seen[boss]?.id !== 'architect'
  return { gone, moved: boss >= 0 && (left || (now !== undefined && now !== boss)), found: now !== undefined }
}

/** His console, or the Temple Console? His cards alone don't tell: the ones you left stay in your list after the run. */
function atHisConsole(state, plan, data) {
  const { board, hand, rewards, lit = [] } = data
  if (hand) return false
  const meets = (b) => !!b && reachable(b).has(architect(b))
  if (!rewards) {
    const inRun = !!state.run && state.run.step !== 'update'
    return lit.length > 0 && (!!state.encounter || (inRun && canUseConsole(state) && meets(state.board)))
  }
  // You use it once a run, and he only moves when the temple closes.
  if (state.consoleUsed || losses(state.board, look(data, [state.board])).moved) return false
  if (state.run || state.encounter) return true
  const shown = state.board.map((c, i) => (board[i] ? { ...board[i], mask: board[i].mask ?? 15 } : Object.hasOwn(board, i) ? null : c))
  return [state.board, plan?.board, shown].some(meets)
}

/** The turn's cards are down and the temple is open. */
const openTemple = (s, plan, board = plan?.board ?? s.board) => ({
  ...s,
  ...((plan && board === plan.board && recordPlan(s, plan)) || submitHand(s, board)),
})

/** The Architect is dead and these of his rewards are on the board. */
const placeRewards = (s, board) =>
  applyEncounter({ ...s, encounter: s.encounter ?? newEncounter('console', s.atlasReady) }, board)

/** `board` with the rewards the picture shows on tiles that were empty. */
const rewardsSeen = (board, seen) =>
  board.map((c, i) => (!c && restricted.includes(seen[i]?.id) ? tile(seen[i].id) : c))

/** Ready to solve? Then go straight to the answer. */
const solved = (s) =>
  s.phase === 'plan' &&
  !s.run &&
  !s.encounter &&
  (s.hand.length || s.sacrifice) &&
  (!s.rush || bossRoute(s.board).tiles.length)
    ? { ...s, phase: 'review', redraw: 0 }
    : s

function atConsole(state, plan, data) {
  const open = state.run || state.encounter || state.phase === 'setup' ? state : openTemple(state, plan)
  let next = applyRewards(open, data)
  // He is dead, whatever the solver thinks about his door: Atziri still comes after him.
  if (!next && open.run?.step === 'atziri') {
    next = applyRewards({ ...open, run: { ...open.run, step: 'architect' } }, data)
    if (next) next = { ...next, run: { ...next.run, step: 'atziri' } }
  }
  if (!next)
    return { problem: 'This is the Architect’s console, but he isn’t connected on your board here. Check the board first.' }
  const { cards, tiles } = next.encounter
  const { rewards } = data
  if (!tiles.length) return { state: next, note: 'No lit tiles seen. Select a card in his console, then read again.' }
  if (!cards.length) return { state: next, note: 'Couldn’t read his cards. Add the ones you see.' }
  if (rewards && (rewards.partial || !rewards.items.every(Boolean)))
    return { state: next, note: 'One of his cards wasn’t readable. Add it, then solve.' }
  return { state: { ...next, encounter: { ...next.encounter, review: true } } }
}

/** Your cards and medallions as far as they are readable; `missed` when some aren't. */
function trays({ hand, inventory }) {
  const found = {}
  if (hand) found.hand = hand.items.filter(Boolean)
  if (inventory && !inventory.partial && inventory.items.every(Boolean)) found.inventory = inventory.items
  return { found, missed: !!hand && (hand.partial || !hand.items.every(Boolean)) }
}
const MISSED = 'Couldn’t read all your cards. Add the missing ones, then solve.'
const NO_CARDS = 'No new cards yet: each run needs 6 crystals.'

/** Still placing cards? Then the board and hand are updated, otherwise the turn is recorded. */
function duringTurn(s, plan, data, stage) {
  const { uncertain = [], hidden = [], hand } = data
  const cardIds = Array(81).fill(null)
  for (const m of plan?.moves ?? []) cardIds[m.i] = plan.cards[m.index]
  const seen = look(data, [s.board, plan?.board, cardIds])
  const playing = s.hand.length > 0 ? s.phase !== 'setup' : s.phase === 'review' && !!plan
  const { gone, moved } = losses(s.board, seen)
  const taken = gone.filter((i) => i !== plan?.sacrifice?.i)
  // You may have sacrificed another tile than the plan did.
  const sacrificed = taken.length === 1 && !!hand && (s.sacrifice || s.hand.some((c) => c.id === 'sacrifice'))
  const placed = newTiles(s.board, seen)
  // The mouse is often still on the tile you just filled. Its card being gone from your hand is proof enough.
  const spent = hand ? s.hand.map((c) => c.id) : []
  for (const id of [...cardsOf(hand), ...placed.map((i) => cardIds[i]?.id)])
    if (spent.includes(id)) spent.splice(spent.indexOf(id), 1)
  for (const { i } of plan?.moves ?? [])
    if (hidden.includes(i) && spent.includes(cardIds[i].id)) {
      spent.splice(spent.indexOf(cardIds[i].id), 1)
      seen[i] = cardIds[i]
    }
  const all =
    !!plan &&
    (plan.moves.length > 0 || !hand) &&
    plan.moves.every((m) => m.i === plan.sacrifice?.i || (!hand && !Object.hasOwn(seen, m.i)) || placed.includes(m.i))
  const drawn = cardsOf(hand)
  const dealt = newCards(s.hand, drawn)
  const over = stage === 'closed' || moved || (taken.length > 0 && !sacrificed) || (dealt > 0 && all && !plan.reroll)

  if (!playing) {
    // Setting up, or waiting for cards: whatever the picture shows is how it is.
  } else if (over) return { state: openTemple(s, plan) }
  else if (dealt && plan?.reroll) {
    const turn = recordPlan(s, plan, true)
    if (turn) s = { ...s, ...turn }
  } else if (all && !plan.reroll) {
    return { state: openTemple(s, plan), done: { note: 'All cards are placed. Now run the temple.' } }
  } else if (stage === 'open') {
    const real = applyCapture({ ...s, hand: [] }, { board: seen }).board
    return { state: openTemple(s, null, real), done: { note: 'Now run the temple.' } }
  } else if (!stage && (dealt ? placed.length || dealt > drawn.length / 2 : !hand && s.hand.length)) return { done: { ask: true } }

  // Tiles nobody can tell apart need your eyes; covered ones just stay as they were.
  const unclear = uncertain.some((i) => !Object.hasOwn(seen, i)) || (s.phase === 'setup' && hidden.length > 0)
  const { found, missed } = trays(data)
  const next = unclear ? s : applyCapture(s, { board: seen, ...found })
  if (next === s) return { state: s, done: { check: true } }
  if (missed) return { state: next, done: { note: MISSED } }
  const covered = hidden.length ? { note: 'A tooltip covers part of the board. Those tiles stay as they were.' } : {}
  return { state: solved(next), done: covered }
}
const newTiles = (before, seen) =>
  Object.keys(seen)
    .map(Number)
    .filter((i) => i !== entrance && seen[i] && !before[i])

/** `stage` is your own word where a picture can't tell: 'placing' cards, temple 'open' or 'closed'. */
export function follow(state, plan, data, stage) {
  const { board, uncertain = [], hand, rewards } = data
  if (!board) return { problem: 'No temple on screen. Open the Temple Console so the whole board shows.' }

  if (atHisConsole(state, plan, data)) return atConsole(state, plan, data)

  const inRun = !!state.run && state.run.step !== 'update'
  let s = state
  let over = stage === 'closed'
  if (!s.run && !s.encounter) {
    const turn = duringTurn(s, plan, data, stage)
    s = turn.state ?? s
    if (turn.done) return { state: s, ...(rewards && !s.run && !s.hand.length ? { note: NO_CARDS } : {}), ...turn.done }
    over = true
  }

  // In the temple, or just out of it.
  const seen = look(data, [s.board, s.encounter?.review && plan?.board])
  const own = (i) => !s.run?.rewards?.includes(i)
  const { gone, moved, found } = losses(s.board, seen)
  over ||= moved || gone.some(own)
  if (!over) {
    const rewarded = rewardsSeen(s.board, seen)
    if (s.encounter || (!s.consoleUsed && inRun && rewarded.some((c, i) => c !== s.board[i])))
      return { state: { ...s, ...placeRewards(s, rewarded) } }
    return { same: true }
  }
  const met = s.consoleUsed || !!s.encounter
  if (s.encounter) s = { ...s, ...placeRewards(s, (s.encounter.review && plan?.board) || s.board) }
  while (s.run.step !== 'update') s = { ...s, run: leaveBoss(s, !skipFight(s.board, s, s.run.step)) }
  if (moved) s = { ...s, consoleUsed: true, run: { ...s.run, architectDefeated: true } }

  const { found: cards, missed } = trays(data)
  let next = applyCapture(s, { board: seen, ...cards })
  if (next === s) return { state: s, check: true }
  const boss = architect(s.board)
  if (moved && !found) next = { ...next, run: { ...next.run, edits: { ...next.run.edits, [boss]: seen[boss] ?? null } } }
  const layout = runLayout(next)
  // A covered empty tile only matters if he could be there, or rewards you placed without a picture of his console.
  const anywhere = layout.needsArchitect || (moved && !met)
  const doubt = s.board.flatMap((c, i) => (!Object.hasOwn(seen, i) && (c || anywhere || uncertain.includes(i)) ? [i] : []))
  if (layout.needsArchitect || doubt.length) return { state: next, matched: true, doubt }

  const lost = layout.original.flatMap((c, i) =>
    c && c.id !== 'architect' && c.id !== layout.board[i]?.id ? [[i, c.id, layout.board[i]?.id ?? null]] : [],
  )
  const now = architect(layout.board)
  const result = {
    state: { ...next, ...completeRun(next, layout.board) },
    lost,
    ...(now !== boss && boss >= 0 ? { moved: [boss, now] } : {}),
  }
  if (missed) return { ...result, note: MISSED }
  if (!hand) return { ...result, note: 'Temple closed. ' + NO_CARDS }
  return { ...result, state: solved(result.state) }
}
