// Scalpel's drag and drop for the bundled Temple Solver. src/main/temple-solver.ts appends it to app.mjs,
// so it shares that module's state and functions while the solver's own files stay unmodified.
{
  const blocks = '.controls [data-act^="offer:"], .controls [data-act^="brush:"]'
  const tileOf = (el) => Number(el.dataset.act.split(':')[1])
  // Setup and Plan show the real board; the other views show a preview or have their own steps.
  const editable = () => state.phase !== 'review' && !state.encounter && !state.run
  // Followed by hand, not with HTML drag and drop, which hands the mouse to Windows: this window floats over a game.
  let drag = null // { source, x, y } once pressed, plus { ghost, over } once it moves

  function stop() {
    drag?.ghost?.remove()
    drag?.over?.classList.remove('dropTarget')
    drag = null
  }
  function lift() {
    const { source } = drag
    const id = source.matches('.cell') ? state.board[tileOf(source)].id : source.dataset.act.split(':')[1]
    // The blocks' icons are upright; the board's are drawn on turned tiles.
    const picture = document.querySelector(`.controls [data-act$=":${id}"] .glyph`) ?? source.querySelector('.glyph')
    drag.ghost = document.createElement('div')
    drag.ghost.className = 'dragGhost'
    drag.ghost.append(picture.cloneNode(true))
    document.body.append(drag.ghost)
  }

  document.addEventListener('pointerdown', (e) => {
    stop()
    const source = e.target.closest(`${blocks}, .cell.filled`)
    // E9 always holds the entrance Path.
    if (!source || e.button || !editable() || source.dataset.act === 'cell:76') return
    drag = { source, x: e.clientX, y: e.clientY }
    source.setPointerCapture(e.pointerId) // Keeps following outside the window.
  })
  document.addEventListener('pointermove', (e) => {
    if (!drag) return
    if (!e.buttons) return stop()
    if (!drag.ghost && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return
    if (!drag.ghost) lift()
    drag.ghost.style.translate = `${e.clientX}px ${e.clientY}px`
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('.cell')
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
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('.cell')
    if (!cell || !editable()) return
    const to = tileOf(cell)
    if (!source.matches('.cell')) place(source.dataset.act.split(':')[1], to)
    else if (tileOf(source) !== to) move(tileOf(source), to)
  })
  document.addEventListener('pointercancel', stop)
  document.addEventListener('dragstart', (e) => e.preventDefault())

  function place(id, to) {
    editing = to
    if (brush?.id === id) return assign(to, brush)
    if (id === 'path') return choosePath('oriented')
    const room = tile(id, minimum(id))
    assign(to, room)
    if (state.board[to] !== room || rooms[id].max === 1) return
    notify(`Placed at tier ${roman[room.t]}. ${locked() ? 'Click Edit, then the room,' : 'Click the room'} to change it.`)
  }

  // Swaps when the tile is taken. Both are cleared first: a Path put over a room counts as that room lost.
  function move(from, to) {
    if (to === 76) return notify('E9 needs a Path with a southwest exit.')
    const { cap } = atlasRules(state)
    const set = (board, i, card) => editTile(board, i, card, cap)
    let board = set(set(set(state.board, from, null), to, null), to, state.board[from])
    if (state.board[to]) board = set(board, from, state.board[to])
    change({ board })
  }
}
