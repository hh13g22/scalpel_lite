// "Read from game" for Scalpel's Temple Solver: works out from one picture where in the run you are, and moves the
// solver to that step. Only logic here; the screens are in temple-solver-modes.mjs. src/main/temple-solver.ts serves
// this file as scalpel-follow.mjs.
import { applyCapture, applyRewards, openedTurn } from './temple-solver/capture-state.mjs'
import { reachable } from './temple-solver/engine.mjs'
import { architect, canUseConsole } from './temple-solver/encounters.mjs'
import { bossRoute } from './temple-solver/rush.mjs'
import {
  applyEncounter,
  completeRun,
  leaveBoss,
  recordPlan,
  runLayout,
  skipFight,
} from './temple-solver/state.mjs'

const cardsOf = (tray) => (tray?.items ?? []).filter((c) => c && c.id !== 'sacrificial').map((c) => c.id)

/** Cards you didn't hold before: the game dealt a new hand, so the turn (or the reroll) is over. */
function newHand(before, after) {
  const left = before.map((c) => c.id)
  return after.some((id) => !left.includes(id) || (left.splice(left.indexOf(id), 1), false))
}

const allPlaced = (plan, board) =>
  plan.moves.length > 0 &&
  plan.moves.every((m) => m.i === plan.sacrifice?.i || board[m.i]?.id === plan.cards[m.index].id)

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
  const next = applyRewards(openedTurn(state, plan), data)
  if (!next)
    return {
      problem: state.consoleUsed
        ? 'You already placed these rewards. Finish the run, then read the Temple Console.'
        : 'This is the Architect’s console, but he isn’t connected on your board here. Check the board first.',
    }
  const { cards, tiles } = next.encounter
  const { rewards } = data
  if (!tiles.length) return { state: next, note: 'No lit tiles seen. Select a card in his console, then read again.' }
  if (!cards.length) return { state: next, note: 'Couldn’t read his cards. Add the ones you see.' }
  if (rewards && (rewards.partial || !rewards.items.every(Boolean)))
    return { state: next, note: 'One of his cards wasn’t readable. Add it, then solve.' }
  return { state: { ...next, encounter: { ...next.encounter, review: true } } }
}

/** `survived` is your word that the run is over although nothing changed. */
export function follow(state, plan, data, survived = false) {
  const { board, uncertain = [], hidden = [], hand, inventory, rewards, lit = [] } = data
  if (!board) return { problem: 'No temple on screen. Open the Temple Console so the whole board shows.' }

  const inRun = !!state.run && state.run.step !== 'update'
  const meets = canUseConsole(state) && reachable(state.board).has(architect(state.board))
  if (!hand && (rewards || (lit.length && (state.encounter || (inRun && meets))))) return atConsole(state, plan, data)

  let s = state
  let over = survived
  if (s.phase === 'review' && plan && !s.run && !s.encounter) {
    const dealt = newHand(s.hand, cardsOf(hand))
    if (dealt || (!plan.reroll && allPlaced(plan, board))) {
      const turn = recordPlan(s, plan, plan.reroll)
      if (turn) {
        s = { ...s, ...turn }
        if (!dealt) return { state: s, note: 'All cards are placed. Now run the temple.' }
        over = !plan.reroll
      }
    }
  }
  if (s.encounter) {
    s = { ...s, ...(s.encounter.review && plan ? applyEncounter(s, plan.board) : { encounter: null }) }
    // His console without cards or lit tiles: the rewards are placed, the run goes on.
    if (!hand) return { state: s }
  }
  if (s.run && s.run.step !== 'update') {
    if (!hand) return { problem: 'Close the temple and open the Temple Console, so your new cards show too.' }
    while (s.run.step !== 'update') s = { ...s, run: leaveBoss(s, !skipFight(s.board, s, s.run.step)) }
  }

  const trays = {}
  if (hand && !hand.partial) trays.hand = hand.items
  if (inventory && !inventory.partial) trays.inventory = inventory.items
  const unclear = uncertain.length || hidden.length || Object.values(trays).some((items) => !items.every(Boolean))
  const next = unclear ? s : applyCapture(s, { board, ...trays })
  if (next === s) return { state: s, check: true }
  if (!next.run) return { state: solved(next) }

  const layout = runLayout(next)
  // Exits and tiers can read differently; only a tile that holds something else proves the temple closed.
  const other = layout.changes.filter((i) => layout.original[i]?.id !== layout.board[i]?.id)
  if (!other.length && !over) return { same: true }
  if (layout.needsArchitect || !hand) return { state: next, matched: true }
  return {
    state: solved({ ...next, ...completeRun(next, layout.board) }),
    lost: other
      .filter((i) => layout.original[i] && layout.original[i].id !== 'architect')
      .map((i) => [i, layout.original[i].id]),
  }
}
