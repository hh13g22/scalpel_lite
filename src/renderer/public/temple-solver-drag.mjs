// Scalpel's drag and drop for the bundled Temple Solver. src/main/temple-solver.ts appends it to app.mjs,
// so it shares that module's state and functions while the solver's own files stay unmodified.
import { playMoves } from './temple-solver-rules.mjs'
{
  const blocks = ['offer', 'brush', 'special', 'remove', 'removeMed'].map((a) => `.controls [data-act^="${a}:"]`)
  const sources = [...blocks, '.controls .move[data-act^="inspect:"]', '.cell'].join(', ')
  const parts = (el) => el.dataset.act.split(':')
  const tileOf = (el) => Number(parts(el)[1])
  const onBoard = (el) => el.matches('.cell, .move')
  // He leaves his tile when you kill him, but that is still where you'd pick him up.
  const roaming = (i) => !!adjustment?.needsArchitect && i === architect(state.board)
  const reviewing = () => state.phase === 'review'
  const planned = (i) => reviewing() && view === 'plan' && plan?.moves.some((m) => m.i === i)
  const set = (board, i, card) => editTile(board, i, card, atlasRules(state).cap)

  function canDrag(el) {
    const [act, id] = parts(el)
    if (state.encounter) return act === 'special' && state.encounter.kind === 'console'
    if (act === 'special') return false
    if (el.matches('.cell') && !preview()[id] && !roaming(Number(id))) return false
    if (state.run) return !!adjustment && (onBoard(el) || act === 'brush') && id !== '76'
    if (!onBoard(el)) return !reviewing() && id !== 'sacrificial'
    if (id === '76') return false // E9 always holds the entrance Path.
    if (reviewing()) return !!plan && !plan.reroll && ['plan', 'current'].includes(view)
    return !!state.board[id]
  }

  // Followed by hand, not with HTML drag and drop, which hands the mouse to Windows: this window floats over a game.
  let drag = null // { source, x, y } once pressed, plus { ghost, over } once it moves
  function stop() {
    drag?.ghost?.remove()
    drag?.over?.classList.remove('dropTarget')
    drag = null
  }
  function lift() {
    const { source } = drag
    const id = onBoard(source) ? (preview()[tileOf(source)]?.id ?? 'architect') : parts(source)[1]
    // The blocks' icons are upright; the board's are drawn on turned tiles.
    const picture =
      (source.matches('.cell') && document.querySelector(`.controls [data-act$=":${id}"] .glyph`)) ||
      source.querySelector('.glyph, img, svg')
    drag.ghost = document.createElement('div')
    drag.ghost.className = 'dragGhost'
    drag.ghost.append(picture.cloneNode(true))
    document.body.append(drag.ghost)
  }

  document.addEventListener('pointerdown', (e) => {
    stop()
    const source = e.target.closest(sources)
    if (!source || e.button || !canDrag(source)) return
    drag = { source, x: e.clientX, y: e.clientY }
    source.setPointerCapture(e.pointerId) // Keeps following outside the window.
  })
  document.addEventListener('pointermove', (e) => {
    if (!drag) return
    if (!e.buttons) return stop()
    if (!drag.ghost && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return
    if (!drag.ghost) lift()
    drag.ghost.style.translate = `${e.clientX}px ${e.clientY}px`
    const under = document.elementFromPoint(e.clientX, e.clientY)
    drag.ghost.classList.toggle('removing', removes(drag.source, under))
    const cell = under?.closest('.cell')
    if (cell === drag.over) return
    drag.over?.classList.remove('dropTarget')
    cell?.classList.add('dropTarget')
    drag.over = cell
  })
  document.addEventListener('pointerup', (e) => {
    const { source, ghost } = drag ?? {}
    stop()
    if (!ghost) return
    // The end of a drag is not also a click on the block.
    const swallow = (click) => click.stopPropagation()
    addEventListener('click', swallow, true)
    setTimeout(() => removeEventListener('click', swallow, true))
    if (!canDrag(source)) return
    const under = document.elementFromPoint(e.clientX, e.clientY)
    const cell = under?.closest('.cell')
    if (cell) return drop(source, tileOf(cell))
    if (!removes(source, under)) return
    const i = tileOf(source)
    const gone = preview()[i]
    assign(i, null)
    if (!preview()[i]) notify(`Removed ${rooms[gone.id].name} from ${coord(i)}. Ctrl+Z brings it back.`)
  })
  document.addEventListener('pointercancel', stop)
  document.addEventListener('dragstart', (e) => e.preventDefault())

  // A room dragged off the board onto the panel is taken away.
  const removes = (source, under) => source.matches('.cell.filled') && !reviewing() && !!under?.closest('.controls')

  function drop(source, to) {
    const [act, value] = parts(source)
    const from = Number(value)
    if (act === 'special') return reward(value, to)
    if (act === 'remove') return playCard(from, to)
    if (act === 'removeMed') return useMedallion(from, to)
    if (!onBoard(source)) return place(value, to)
    if (from === to) return
    if (roaming(from)) return assign(to, tile('architect'))
    if (planned(from)) return replan(from, to)
    if (reviewing() && !state.board[from]) return
    move(from, to)
  }

  function place(id, to) {
    editing = to
    const old = ['access', 'sacrifice'].includes(id) ? preview().findIndex((c) => c?.id === id) : -1
    // The temple only ever has one of these, so a second one means it moved.
    if (old >= 0) return old === to ? undefined : move(old, to)
    if (brush?.id === id) return assign(to, { ...brush })
    if (id === 'path') return choosePath('oriented')
    const room = tile(id, minimum(id))
    assign(to, room)
    if (preview()[to]?.id !== id || rooms[id].max === 1) return
    notify(`Placed at tier ${roman[room.t]}. ${locked() ? 'Click Edit, then the room,' : 'Click the room'} to change it.`)
  }

  // Swaps when the tile is taken. Both are cleared first: a Path put over a room counts as that room lost.
  function move(from, to) {
    if (to === 76) return notify('E9 needs a Path with a southwest exit.')
    const board = preview()
    if (adjustment) {
      const run = amendRun(state.run, board, to, board[from])
      return change({ run: amendRun(run, board, from, board[to]) })
    }
    let next = set(set(set(state.board, from, null), to, null), to, state.board[from])
    if (state.board[to]) next = set(next, from, state.board[to])
    change({ board: next })
  }

  // A card from your hand: you placed it in game, so it leaves the hand.
  function playCard(n, to) {
    const card = state.hand[n]
    if (state.board[to]) return notify(`${coord(to)} is taken. Cards only go on empty tiles.`)
    const played = playMoves(state.board, { cards: [card] }, [{ index: 0, i: to }], [], [], state)
    change({ board: played ?? set(state.board, to, card), hand: state.hand.filter((_, i) => i !== n) })
    if (!played) notify(`Placed, but the game wouldn’t allow ${rooms[card.id].name} at ${coord(to)}: nothing there connects to it.`)
  }

  // A medallion on a tile: you used it there in game.
  function useMedallion(n, to) {
    const item = state.inventory[n]
    const [kind, id] = item.split(':')
    const room = state.board[to]
    const spend = (card, text) => {
      change({ board: set(state.board, to, card), inventory: state.inventory.filter((_, i) => i !== n) })
      notify(text)
    }
    const where = room && rooms[room.id].name + ' at ' + coord(to)
    if (kind === 'add') {
      if (room) return notify(`${coord(to)} is taken. Drop it on an empty tile.`)
      return spend(tile(id), `Placed ${rooms[id].name} at ${coord(to)}.`)
    }
    if (kind === 'reroll' || kind === 'waystone')
      return notify(`${titleOf(item)} isn’t used on a tile. Solve the turn to see when to use it.`)
    if (!room || to === 76) return notify('Drop it on a room.')
    if (kind === 'lock')
      return room.locked ? notify('Already protected.') : spend({ ...room, locked: true }, `Protected ${where} for the next run.`)
    if (kind === 'upgrade') {
      if (room.upgraded) return notify('A room can only be upgraded once.')
      const { cap } = atlasRules(state)
      if (room.t >= Math.min(cap, rooms[room.id].max)) return notify(`${where} is already at its highest tier.`)
      return spend({ ...room, t: room.t + 1, upgraded: true }, `Upgraded ${where} to tier ${roman[room.t + 1]}.`)
    }
    if (kind === 'extra')
      return room.id === 'architect'
        ? spend({ ...room, extra: true }, 'Used on the Architect: one more reward slot.')
        : notify('Drop it on the Architect.')
    if (!restricted.includes(room.id) || room.id === 'access') return notify('Drop it on a special room, not on Royal Access.')
    spend(room, '')
    editing = to
    dialog(
      'Which room did it become at ' + coord(to) + '?',
      picker(
        restricted.filter((k) => k !== 'access'),
        'choose',
      ),
    )
  }

  // A console reward: you already chose this tile in game.
  function reward(id, to) {
    const e = state.encounter
    if (!canMark(state.board, to)) return notify('Rewards only go on empty tiles.')
    const chosen = (e.review ? plan.moves : []).filter((m) => m.i !== to && !(id === 'access' && m.card.id === id))
    const cards = [...e.cards, { id }]
    const moves = [...chosen, { index: cards.length - 1, i: to, card: tile(id) }]
    const board = state.board.slice()
    for (const m of moves) board[m.i] = m.card
    change(
      { encounter: { ...e, cards, tiles: [...new Set([...e.tiles, to])], review: true } },
      { board, moves, optional: [] },
    )
  }

  // One of this turn's numbered cards: put it somewhere else and keep the rest of the plan.
  function replan(from, to) {
    if (plan.board[to]) return notify(`${coord(to)} is taken. Move this card to an empty tile.`)
    const shift = (m) => (m.i === from ? { ...m, i: to } : m)
    const moves = plan.moves.map(shift)
    const spend = plan.spend.map(shift)
    const sacrifice = plan.sacrifice && shift(plan.sacrifice)
    const board = playMoves(state.board, plan, moves, spend, state.inventory, state, sacrifice?.i)
    if (!board) return notify(`That doesn’t work at ${coord(to)}: this card or a later one wouldn’t connect.`)
    plan = { ...plan, board, moves, spend, ...(sacrifice ? { sacrifice } : {}), ...(plan.route ? { route: bossRoute(board) } : {}) }
    goal = null
    projection = predict()
    render()
  }
}
