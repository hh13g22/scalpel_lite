// Scalpel's goals, warnings, after-run screen and one-press screenshot for the bundled Temple Solver.
// src/main/temple-solver.ts appends this to app.mjs, so it shares that module's state and replaces some of its
// functions while the solver's own files stay unmodified.
import { follow } from './temple-solver-follow.mjs'
import {
  clearPlan,
  isClean,
  loopTiles,
  reach,
  snakeBlockers,
  snakeProblems,
  vaultsLeft,
} from './temple-solver-rules.mjs'
{
  const at = (tiles) => tiles.map(coord).join(', ')
  const many = (n, one) => n + ' ' + one + (n === 1 ? '' : 's')
  const banner = (kind, title, text = '', extra = '') =>
    `<div class="reach ${kind}" role="status"><strong>${title}</strong>${text ? `<span>${text}</span>` : ''}${extra}</div>`

  // --- Goals -------------------------------------------------------------------------------------------------

  const AIMS = {
    rush: [glyph('atziri'), 'Atziri rush', 'Gets you to Atziri as fast as possible. Each kill earns Temple Atlas points. Start here.'],
    snake: [glyph('armoury'), 'Snake', 'Builds one long chain of rooms to farm. Needs all Atlas points and a clean board.'],
    clear: [icon('erase'), 'Clear temple', 'Tears the temple down: connects the special rooms so they go away, and opens the bosses.'],
    smithies: [glyph('smithy'), 'Infusers', 'Builds Smithies to sell their Vaal Infusers.'],
  }
  // Not one of the solver's own settings, so its restore() drops it.
  try {
    if (state.rush && JSON.parse(localStorage.getItem(storageKey)).clear) state = { ...state, clear: true }
  } catch {
    // Nothing saved.
  }
  const aim = () =>
    state.rush ? (state.clear ? 'clear' : 'rush') : state.smithies ? 'smithies' : state.snake ? 'snake' : 'none'

  function setAim(id) {
    if (state.encounter || state.run) return notify('Finish this run first.')
    const next = id === aim() ? 'none' : id
    change({
      rush: next === 'rush' || next === 'clear',
      clear: next === 'clear',
      smithies: next === 'smithies',
      // Undo keeps this one as it is, so it only changes with the Snake switch itself.
      snake: next === 'snake' || (next !== 'none' && state.snake),
      custom: false,
      rushed: false,
      skipReroll: false,
    })
  }

  // The switches sit in the top row, not in the panel.
  modeSwitch = () => ''
  const aimSwitches = () =>
    Object.entries(AIMS)
      .map(([id, [picture, label, about]]) =>
        button(
          'aim:' + id,
          picture + label + '<span></span>',
          'rushSwitch',
          `role="switch" aria-checked="${id === aim()}" title="${about}"`,
        ),
      )
      .join('')

  // --- Can I get there this turn? ------------------------------------------------------------------------------

  function reachBanner(board, checking = false) {
    const r = reach(board)
    if (r.status === 'missing') return ''
    if (r.status === 'blocked')
      return banner(
        'no',
        `There is no way to ${r.boss} on this board`,
        `Rooms block every route to ${coord(r.target)}. Check the board against the game, or clear the temple.`,
      )
    if (r.status !== 'short') {
      const moves = plan?.moves.length ?? 0
      if (r.status === 'room')
        return banner(
          'no',
          `Not yet: ${r.boss === 'Atziri' ? 'Atziri’s' : 'the Architect’s'} door is locked`,
          `Connect ${many(r.need, 'more room')} first. Paths don’t count.`,
        )
      return moves
        ? banner('yes', `You can reach ${r.boss} this turn`, `Place ${many(moves, 'card')} in the order shown.`)
        : banner('yes', `The way to ${r.boss} is open`, 'Open the temple and fight.')
    }
    const left = `${many(r.gaps.length, 'tile')} still empty: ${at(r.gaps)}.`
    const fits = r.fits.length <= 4 ? ' Only these fit next: ' + r.fits.join(', ') + '.' : ' Paths work best.'
    if (checking) return banner('wait', 'Checking your cards…', left)
    if (!plan || (!state.hand.length && !plan.moves.length)) return banner('wait', `${r.boss === 'Atziri' ? 'Atziri' : 'The Architect'} is ${many(r.gaps.length, 'tile')} away`, `Add your cards to see if you can get there this turn. Empty: ${at(r.gaps)}.`)
    if (plan.reroll) return banner('no', `You can’t reach ${r.boss} with these cards`, 'Reroll them. ' + left + fits)
    return banner(
      'no',
      `You can’t reach ${r.boss} this turn`,
      left +
        fits +
        (plan.moves.length ? ' The cards below get you closer.' : ' None of your cards help: skip this hand in game.'),
    )
  }

  // --- Clear temple --------------------------------------------------------------------------------------------

  function clearPanel(board) {
    if (isClean(board, state)) {
      const next = state.atlasReady
        ? button('aim:snake', glyph('armoury') + ' Start the snake', 'small')
        : button('aim:rush', glyph('atziri') + ' Rush Atziri for Atlas points', 'small')
      return banner('yes', 'Your temple is clean', 'Nothing is left in the snake’s way.', next)
    }
    const vaults = vaultsLeft(board)
    const blockers = snakeBlockers(board, state).filter((i) => !restricted.includes(board[i].id))
    const boss = reach(board)
    const row = (picture, label, status, done) =>
      `<div class="lossRow clearRow ${done ? 'done' : ''}">${picture}<span>${label}</span><strong>${status}</strong></div>`
    const away = (n) => (Number.isFinite(n) ? many(n, 'tile') + ' away' : 'Blocked')
    const rows = vaults.map(({ i, id, need }) =>
      row(glyph(id), rooms[id].name + ' · ' + coord(i), need ? away(need) : 'Goes this run', !need),
    )
    const bosses = ['short', 'ready', 'room'].includes(boss.status)
      ? row(
          glyph(boss.boss === 'Atziri' ? 'atziri' : 'architect'),
          boss.boss === 'Atziri' ? 'Kill Atziri: clears the most' : 'Kill the Architect',
          boss.status === 'short' ? away(boss.gaps.length) : 'Open',
          boss.status !== 'short',
        )
      : ''
    const title = vaults.length ? many(vaults.length, 'special room') + ' left to clear' : 'No special rooms left'
    const shown = 4
    return `<section class="clearList"><h3 class="order">${hint(title, 'A special room only goes away after you connect it to the entrance and finish that run. Loot it on the way.')}</h3>
      ${bosses}${rows.slice(0, shown).join('')}
      ${rows.length > shown ? `<details><summary>${rows.length - shown} more, further away</summary>${rows.slice(shown).join('')}</details>` : ''}
      ${blockers.length ? `<p>${hint(many(blockers.length, 'other tile') + ' in the snake’s way', at(blockers) + '. Runs and boss kills destroy these at random. A Sacrifice Room card removes one you choose.')}</p>` : ''}
    </section>`
  }

  function clearResult(board) {
    const before = reachable(state.board)
    const connected = vaultsLeft(board).filter(({ i, need }) => !need && !before.has(i))
    if (connected.length)
      return banner(
        'yes',
        `This turn clears ${many(connected.length, 'special room')}`,
        connected.map(({ i, id }) => rooms[id].name + ' at ' + coord(i)).join(', ') + '. Gone when you finish the run.',
      )
    const { status, boss } = reach(board)
    if (status === 'ready') return banner('yes', `You can reach ${boss} this turn`, 'Boss kills destroy the most rooms.')
    const nearest = vaultsLeft(board).find((v) => v.need && Number.isFinite(v.need))
    const goal = nearest ? `Nearest: ${coord(nearest.i)}, ${many(nearest.need, 'tile')} away.` : ''
    return plan.moves.length
      ? banner('no', 'Nothing can be cleared this turn', goal + ' The cards below get you closer.')
      : banner('no', 'Nothing can be cleared this turn', goal + ' None of your cards help: skip this hand in game.')
  }

  const baseCalculate = calculate
  calculate = (kind) => {
    if (!state.clear || !state.rush || kind !== 'plan') return baseCalculate(kind)
    const snapshot = state
    setTimeout(() => {
      if (state !== snapshot || plan) return
      plan = clearPlan(state.board, state.hand, state)
      projection = predict()
      render()
    })
  }

  // Special rooms are what a snake or a clear-out has to get rid of, so neither takes new ones. Royal Access is
  // the exception while clearing: it leads to Atziri, whose death clears the most.
  const baseRewards = currentRewards
  currentRewards = () => {
    const { cards } = state.encounter
    if (aim() === 'snake') return { board: state.board, moves: [], optional: [] }
    if (aim() !== 'clear') return baseRewards()
    const access = cards.filter((c) => c.id === 'access')
    if (!access.length) return { board: state.board, moves: [], optional: [] }
    return { ...planEncounter({ ...state, encounter: { ...state.encounter, cards: access, picks: [] } }), optional: [] }
  }

  // --- Snake rules ---------------------------------------------------------------------------------------------

  const FIX = {
    clean: ['aim:clear', icon('erase') + ' Clear temple'],
    atlas: ['aim:rush', glyph('atziri') + ' Atziri rush'],
  }
  function snakeChecks(board) {
    const problems = snakeProblems(board, state)
    if (!problems.length) return `<p class="ruleOk">${icon('check')} No snake rules broken</p>`
    const row = ({ id, level, title, detail }) => {
      const fix = FIX[id] ? button(FIX[id][0], FIX[id][1], 'small') : ''
      const have = id === 'atlas' ? button('ready', 'I have all 36', 'small') : ''
      return banner(level === 'danger' ? 'no' : 'warn', title, detail, fix || have ? `<div class="fixes">${fix}${have}</div>` : '')
    }
    const [first, ...rest] = problems
    const urgent = rest.filter((p) => p.level === 'danger')
    const others = rest.filter((p) => p.level !== 'danger')
    return (
      [first, ...urgent].map(row).join('') +
      (others.length
        ? `<details class="moreRules"><summary>${many(others.length, 'more warning')}</summary>${others.map(row).join('')}</details>`
        : '')
    )
  }

  const baseChange = change
  change = (patch, nextPlan, pendingPlan) => {
    const before = state
    // Checked by hand in the dialog: the after-run screen then only asks you to save.
    if (checking && patch.run?.step === 'update' && patch.run !== state.run) matchedRun = patch.run
    baseChange(patch, nextPlan, pendingPlan)
    if (aim() !== 'snake' || !patch.board || modal.open) return
    const loop = loopTiles(state.board, state)
    if (loop.length && !loopTiles(before.board, before).length)
      // After whatever message the edit itself shows.
      setTimeout(() =>
        notify(`Careful: the snake now touches itself at ${at(loop.slice(0, 4))}. A loop bricks it. Undo with Ctrl+Z.`),
      )
  }

  // --- Setup, Plan and Review ------------------------------------------------------------------------------------

  const readButton = (label, cls) => button('game', icon('camera') + ' ' + label, cls)

  const baseSetup = setup
  setup = () => {
    const page = baseSetup()
    if (count(state.board) > 1) return page
    return page.replace('</h2>', `</h2><p>Open the Temple Console in PoE2, then:</p>${readButton('Read it from the game', 'primary')}<p>Or build it by hand:</p>`)
  }

  // The solver suggests its own strategies here; ours are the switches at the top.
  rushDone = () =>
    state.rushed && aim() === 'rush'
      ? banner(
          'yes',
          'Atziri is down',
          state.atlasReady ? 'You have all Atlas points: time to clear the temple.' : 'Take your Atlas points, then rush her again.',
          state.atlasReady
            ? button('aim:clear', icon('erase') + ' Clear temple', 'small')
            : button('ready', 'I have all 36 points', 'small'),
        )
      : ''

  const baseHint = planningHint
  planningHint = () => {
    if (aim() === 'clear') return clearPanel(state.board) + baseHint()
    if (aim() !== 'snake') return baseHint()
    // On a messy board the solver's own advice is the same "clear it first".
    const messy = snakeProblems(state.board, state).some((p) => p.id === 'clean')
    return snakeChecks(state.board) + (messy ? '' : baseHint())
  }

  const baseNote = rushNote
  rushNote = (board) => {
    const note = aim() !== 'clear' || royalAtRisk(board) || reach(board).status === 'room' ? baseNote(board) : ''
    if (state.phase !== 'plan' || state.encounter || state.run) return note
    // Only shown while entering cards; Review puts its own result on top.
    if (aim() === 'clear') return note
    const cards = state.hand.length || state.inventory.some((k) => k.startsWith('add:'))
    return reachBanner(plan?.board ?? board, !plan && !!cards) + note
  }

  const onBoardOnly = ['architect', 'legion', 'transcendent', ...restricted]
  const palette = (summary, list) => `<details class="onBoard"><summary>${summary}</summary>${picker(list, 'brush')}</details>`
  const basePlanning = planning
  planning = () => {
    const page = basePlanning()
    if (state.encounter || state.run) return page
    const extra = palette('Architect and special rooms: drag onto the board', onBoardOnly)
    return (lostBanner() + page)
      .replace(' Solve rush', aim() === 'clear' ? ' Find what to clear' : ' Solve rush')
      .replace('<div class="cta', extra + '<div class="cta')
  }

  const baseReview = review
  review = () => {
    const page = baseReview()
    if (!plan || view !== 'plan') return lostBanner() + page
    const top = lostBanner() + (plan.reroll ? '' : runSteps())
    if (aim() === 'rush') return top + reachBanner(plan.board) + page
    if (aim() === 'clear') return top + clearResult(plan.board) + page
    const useless = plan.moves.length || plan.reroll ? '' : banner('no', 'None of these cards help this turn')
    return top + useless + (aim() === 'snake' ? snakeChecks(plan.board) : '') + page
  }

  // --- During and after the run ------------------------------------------------------------------------------------

  /** The whole run as a checklist, with the step you're on marked. Read from game moves it along. */
  function runSteps() {
    const { run, encounter } = state
    const board = state.phase === 'review' && plan ? plan.board : state.board
    const first = run?.step === 'update' ? 'update' : beginRun(board, { ...state, consoleUsed: false }).step
    const hisTurn =
      first === 'architect' ? !skipFight(board, state, 'architect') : first === 'atziri' && architectOnTheWay(board)
    const herTurn = first === 'atziri' && !doorsNeed(board) && !skipFight(board, state, 'atziri')
    const steps = [['place', 'Place the numbered cards, then open the temple']]
    if (hisTurn || encounter || state.consoleUsed) {
      steps.push(['architect', 'Kill the Architect', 'Open his console, select a card, press Read from game'])
      steps.push(['rewards', 'Place his rewards', 'In the numbered order'])
    }
    if (herTurn) steps.push(['atziri', 'Kill Atziri'])
    steps.push(['update', 'Close the temple', 'Open the Temple Console again, press Read from game'])
    const now = encounter
      ? 'rewards'
      : !run
        ? 'place'
        : run.step === 'update'
          ? 'update'
          : hisTurn && !state.consoleUsed
            ? 'architect'
            : herTurn
              ? 'atziri'
              : 'update'
    const current = steps.findIndex(([id]) => id === now)
    return `<ol class="runSteps">${steps
      .map(([, title, how], i) => {
        const on = i === current
        return `<li class="${i < current ? 'done' : on ? 'now' : ''}" ${on ? 'aria-current="step"' : ''}><strong>${title}</strong>${how && i >= current ? `<span>${how}</span>` : ''}</li>`
      })
      .join('')}</ol>`
  }
  const architectOnTheWay = (board) =>
    meetsArchitect(board) && !skipFight(board, { ...state, run: { atziri: true } }, 'architect')

  let lostAt = null // What the last Read from game found missing, shown for the turn after it.
  function lostBanner() {
    if (!lostAt || lostAt.turn !== state.turn) return ''
    const { lost, moved } = lostAt
    const names = (tiles) => tiles.map(([i, id]) => rooms[id].name + ' ' + coord(i)).join(', ')
    const paths = lost.filter(([, , now]) => now === 'path')
    const gone = lost.filter(([, , now]) => now !== 'path')
    const text = [
      moved && `The Architect moved from ${coord(moved[0])} to ${coord(moved[1])}.`,
      gone.length && `Gone: ${names(gone)}.`,
      paths.length && `Now just Paths: ${names(paths)}.`,
    ]
    return banner(
      'wait',
      lost.length ? 'The temple lost ' + many(lost.length, 'tile') : 'The temple lost nothing',
      text.filter(Boolean).join(' '),
      button('undo', 'Not right? Undo', 'small'),
    )
  }

  bossPanel = () => {
    const atziri = state.run.step === 'atziri'
    const both = atziri && !state.consoleUsed && meetsArchitect(state.board)
    const skip = skipFight(state.board, state, state.run.step)
    const boss = atziri ? 'Atziri' : 'the Architect'
    return `<h2>Run the temple now</h2>
      ${runSteps()}
      ${skip ? (atziri ? skipAtziri() : architectAdvice(state.board)) : ''}
      ${readButton('Read from game', 'primary')}
      ${visitRooms(state.board, visiting)}
      ${state.rush ? '' : preserve(state.board)}
      <details class="byHand"><summary>Without a screenshot</summary>
        ${both || !atziri ? button('trigger:console', glyph('architect') + ' I killed the Architect', 'small') : ''}
        ${atziri ? button('defeated', glyph('atziri') + ' I killed Atziri', 'small') : ''}
        ${button('skipBoss', 'I skipped ' + boss, 'small')}
      </details>`
  }

  let matchedRun = null
  updatePanel = () => {
    const { changes, needsArchitect, spies, board } = adjustment
    const rows = changes.map(changeRow).join('')
    const edited = Object.keys(state.run.edits).length > 0
    const matched = matchedRun === state.run
    const boss = architect(state.board)
    const moved = architect(board)
    const tierCheck = spies.length ? [...reachable(state.board)].filter((i) => board[i]?.id === 'spymaster') : []
    const byHand = {
      move: 'Click the tile the Architect is on now.',
      remove: 'Click a tile that is gone. Click it again to bring it back. Drag a room that moved.',
      path: 'Click a tile, then pick the exits of its Path.',
      change: 'Click a tile to change its room or tier.',
    }[activeTool()]
    const where = !needsArchitect
      ? state.run.architectDefeated
        ? button('runTool:move', glyph('architect') + '<span>Architect</span><strong>' + (moved === boss ? 'Still at ' + coord(boss) : coord(boss) + ' → ' + coord(moved)) + '</strong>', 'use')
        : ''
      : banner(
          'warn',
          'Where is the Architect now?',
          'He moves after you kill him. Click his new tile, or drag him there.',
          board[boss] ? '' : button('stayed:' + boss, 'He’s still at ' + coord(boss), 'small'),
        )
    const missedBoss = !state.consoleUsed && reachable(state.board).has(boss) && state.board.some((c) => c?.id === 'access')
    const doubt = (unread?.run === state.run && unread.doubt) || []
    const save = changes.length ? 'Save ' + many(changes.length, 'change') : 'Nothing changed'
    const sure = matched || edited
    return `${matched ? '' : runSteps()}<h2>What did the temple lose?</h2>
      ${
        doubt.length
          ? banner(
              'warn',
              `Couldn’t see ${at(doubt.slice(0, 6))}${doubt.length > 6 ? ` and ${doubt.length - 6} more` : ''}`,
              'Move the mouse off the board and read again. Or mark by hand what is gone there, then save.',
              readButton('Read again', 'small'),
            )
          : matched
          ? banner('yes', 'Matched to the game', 'Check the list, then save.')
          : `<p>Open the Temple Console in PoE2, then press:</p>${readButton('Match it from the game', sure ? 'secondary' : 'primary')}
        <p class="byHand"><strong>Or by hand:</strong> ${byHand}</p>`
      }
      ${where}
      ${rows ? `<h3 class="order">${sure ? 'Changes' : 'Already marked: these always go'}</h3>${rows}` : ''}
      ${tierCheck.length ? `<h3 class="order">Check Spymaster tiers</h3><div class="chips">${tierCheck.map((i) => button('editSpy:' + i, glyph('spymaster') + coord(i) + ' · ' + roman[board[i].t] + icon('edit'), 'chip')).join('')}</div>` : ''}
      ${missedBoss ? button('trigger:console', glyph('architect') + ' I also killed the Architect', 'small') : ''}
      ${palette('Something new on the board? Drag it on', ids)}
      <div class="cta">${button(changes.length ? 'saveRun' : 'unchanged', icon('check') + ' ' + save, sure ? 'primary' : 'secondary', needsArchitect ? 'disabled' : '')}</div>
      ${!state.run.architectDefeated && changes.length && !edited ? button('unchanged', 'Nothing changed at all', 'small finish') : ''}`
  }

  // A picked room is placed with a click here too.
  const baseAdjust = adjustTile
  adjustTile = (i) => {
    if (!brush || brush.id === 'erase') return baseAdjust(i)
    const card = { ...brush }
    brush = null
    return assign(i, card)
  }

  const baseSpecial = specialPanel
  specialPanel = () => {
    const page = baseSpecial()
    const note = {
      snake: ['Take nothing', 'Special rooms sit on the snake’s tiles until you walk to them and complete them once.'],
      clear: ['Take only Royal Access', 'It leads to Atziri. Any other special room is one more to clear.'],
    }[aim()]
    const drop = state.encounter.review
      ? palette('Placed something else? Drag it on', []).replace(/<div class="picker"><\/div>/, () => picker(pool(state.board, state.encounter), 'special'))
      : ''
    const read = state.encounter.review ? '' : readButton('Read his console from the game', 'primary')
    return runSteps() + read + (note ? banner('warn', ...note) : '') + page.replace('<div class="cta', drop + '<div class="cta')
  }

  // --- One-press screenshot ------------------------------------------------------------------------------------

  const CLOSED = 'Scalpel can’t find the Path of Exile 2 window. Start the game and open the Temple Console.'
  const FAILURES = { bounds: CLOSED, geometry: CLOSED }
  let checking = false // A picture that needed a look by hand is open in the solver's own dialog.
  const readPicture = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new Worker(new URL('./capture-worker.mjs', import.meta.url), { type: 'module' })
      const done = (use, value) => (reader.terminate(), use(value))
      reader.onmessage = ({ data }) => done(...(data.error ? [reject, Error('Couldn’t read the picture.')] : [resolve, data]))
      reader.onerror = () => done(reject, Error('Couldn’t read the picture.'))
      reader.postMessage(blob)
    })
  const problem = (title, text, extra = '') =>
    dialog(title, banner('no', title, text, `<div class="fixes">${readButton('Try again', 'small')}${extra}</div>`))

  let unread = null // Tiles the last picture couldn't show, for the run it was read into.
  let retry = null // Reads the last picture again with your answer to where you are.
  async function apply(result, blob) {
    if (result.problem) return problem('Nothing to read yet', result.problem)
    if (result.same)
      return problem(
        'Your temple hasn’t changed',
        'It looks the same as before the run. Close the temple first, then open the Temple Console and read it again.',
        button('stage:closed', 'I closed it, it lost nothing', 'small'),
      )
    if (result.ask)
      return dialog(
        'Where are you now?',
        banner(
          'wait',
          'Where are you now?',
          'The board and your cards don’t show it for sure this time.',
          `<div class="fixes">${button('stage:placing', 'Still placing cards', 'small')}${button('stage:open', 'The temple is open', 'small')}${button('stage:closed', 'I closed the temple', 'small')}</div>`,
        ),
      )
    if (result.matched) matchedRun = result.state.run
    unread = result.doubt?.length ? { run: result.state.run, doubt: result.doubt } : null
    if (result.lost) lostAt = { turn: result.state.turn, lost: result.lost, moved: result.moved }
    brush = null
    enlarged = false
    if (result.state !== state) change({ clear: state.clear, ...result.state })
    if (result.note) notify(result.note)
    if (!result.check) return
    checking = true
    await capture(blob)
  }
  async function readGame() {
    modal.close()
    notify('Looking at Path of Exile 2…')
    const before = state
    try {
      const reply = await fetch('./game.png', { method: 'POST' })
      if (!reply.ok) throw Error(FAILURES[await reply.text()] ?? 'Couldn’t take the picture.')
      const blob = await reply.blob()
      const data = await readPicture(blob)
      notify('')
      if (state !== before) return notify('You changed something meanwhile. Press Read from game again.')
      retry = (stage) => state === before && apply(follow(state, plan, data, stage), blob)
      await apply(follow(state, plan, data), blob)
    } catch (error) {
      notify('')
      problem('No picture of the game', error.message + ' You can still paste a screenshot with Ctrl+V.')
    }
  }
  const baseCapture = capture
  capture = (file) => {
    if (!file) checking = false
    return baseCapture(file)
  }

  // --- Wiring --------------------------------------------------------------------------------------------------

  const baseAct = act
  act = (action) => {
    const [a, x] = action.split(':')
    if (a === 'aim') return setAim(x)
    if (a === 'game') return readGame()
    if (a === 'stage') return (modal.close(), retry?.(x))
    if (a === 'saveRun' || a === 'unchanged') {
      baseAct(action)
      // The new hand came with the picture: go straight to the next plan.
      if (state.phase === 'plan' && !state.run && state.hand.length) baseAct('solve')
      return
    }
    if (a === 'stayed') return assign(Number(x), tile('architect'))
    // The board is locked while planning: these rooms are dragged, not painted.
    if (a === 'brush' && locked()) return notify('Drag it onto its tile on the board.')
    return baseAct(action)
  }
  const captureButton = $('#nav [data-act="capture"]')
  captureButton.querySelector('span').textContent = 'Paste image'
  captureButton.title = 'Paste or upload a screenshot instead'
  captureButton.insertAdjacentHTML(
    'beforebegin',
    button('game', icon('camera') + '<span>Read from game</span>', 'navbtn readGame', 'title="Takes a picture of PoE2, reads your temple from it, then throws the picture away"'),
  )
  $('nav .tool').insertAdjacentHTML('beforebegin', '<div class="aims" role="group" aria-label="Goal"></div>')
  const baseRender = render
  render = () => {
    baseRender()
    // The goal can't change halfway through a run.
    $('nav .aims').hidden = !!(state.encounter || state.run)
    update($('nav .aims'), aimSwitches())
  }
  render()
}
