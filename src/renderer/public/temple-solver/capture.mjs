import { rooms, medallionRooms, offered } from './rooms.mjs'
import { medallions, runLayout } from './state.mjs'
import { coord, minimum, paths, pathName, tile } from './engine.mjs'
import { icon, glyph, medal } from './icons.mjs'
import { bossRoute } from './rush.mjs'
import { applyCapture, applyRewards, confirmedTurn, openedTurn, storedTile } from './capture-state.mjs'

const action = (value, label, cls = '', attr = '') =>
  `<button type="button" class="${cls}" data-shot="${value}" ${attr}>${label}</button>`
const keys = ['board', 'hand', 'inventory']
const headings = { board: 'Temple', hand: 'Room cards', inventory: 'Medallions' }
const formats = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/bmp']
const accepted = formats.join(',')
const problems = {
  picture: 'This file doesn’t open as a picture. Save it as a PNG or JPEG.',
  icons: 'The room icons didn’t load. Check your connection and try again.',
  hidden: 'Your browser scrambles pictures to stop tracking. Allow canvas for this page or use another browser.',
  small: 'This picture is too small to read. Use the original, not a preview.',
  unclear: 'Many tiles are hard to read. Use the original screenshot and turn HDR off.',
}
let dispose

export function openCapture({ state, plan, file, atConsole, modal, dialog, name, titleOf, roman, apply }) {
  dispose?.()
  const session = new AbortController()
  const { signal } = session
  const finished = confirmedTurn(state, plan)
  let base = state
  let saved = state.run ? runLayout(state).board : state.board
  let worker,
    result,
    source,
    current,
    next,
    check,
    reading = 0
  const selected = new Set()
  dispose = () => {
    session.abort()
    worker?.terminate()
    if (source) URL.revokeObjectURL(source)
    dispose = null
  }
  modal.addEventListener(
    'close',
    () => {
      if (!modal.open) dispose?.()
    },
    { signal },
  )
  function show(title, html) {
    dialog(title, '<div class="capture">' + html + '</div>')
    modal.scrollTop = 0
    modal.querySelector('[data-shot]')?.focus({ preventScroll: true })
  }
  function start(message = '') {
    show(
      'Paste screenshot',
      `
      <div class="capture-drop">
        ${icon('camera')}
        <strong>Paste or drop a screenshot of ${atConsole ? 'the Architect’s console' : 'the Temple Console'}</strong>
        <span>${atConsole ? 'Select a card in game first so the tiles light up.' : 'Keep the entrance or Atziri in view. Select a Path card in game if you have one.'}</span>
      </div>
      ${message ? '<p role="alert" class="warning">' + message + '</p>' : ''}
      <div class="capture-actions">
        ${navigator.clipboard?.read ? action('clipboard', icon('clipboard') + ' Use clipboard', 'secondary') : ''}
        ${action('upload', icon('upload') + ' Upload screenshot', 'primary')}
      </div>
      <input type="file" hidden accept="${accepted}">
      <p class="capture-note">Processed on this device. Images aren’t saved.</p>`,
    )
  }
  async function clipboard() {
    const attempt = ++reading
    try {
      const items = await navigator.clipboard.read()
      for (const item of items) {
        const type = item.types.find((t) => formats.includes(t))
        if (!type) continue
        const blob = await item.getType(type)
        if (!signal.aborted && attempt === reading) read(blob)
        return
      }
      if (!signal.aborted && attempt === reading) start('Copy a screenshot first, or choose a file.')
    } catch {
      if (!signal.aborted && attempt === reading)
        start('Clipboard unavailable. Paste with Ctrl+V or choose a file.')
    }
  }
  function read(blob) {
    reading++
    if (!formats.includes(blob.type)) return start(problems.picture)
    if (blob.size > 150 * 1024 * 1024)
      return start('This file is over 150 MB. Crop it to the game or save it as a JPEG.')
    show(
      'Reading screenshot',
      '<div class="capture-reading" role="status">Looking for tiles, cards and medallions…</div>',
    )
    const failed = (problem) => {
      worker?.terminate()
      start(problems[problem] ?? 'Couldn’t read this picture. Reload the page and try again.')
    }
    try {
      worker = new Worker(new URL('./capture-worker.mjs', import.meta.url), { type: 'module' })
      worker.onerror = failed
      worker.onmessage = ({ data }) => {
        worker.terminate()
        if (data.error) return failed(data.error)
        if (atConsole || (data.rewards && state.phase !== 'setup' && (state.run || !data.uncertain.length))) {
          const readable = !data.hand && (data.rewards || data.lit.length)
          const next = readable && applyRewards(openedTurn(state, plan), data)
          if (next) {
            modal.close()
            const corrected = next.board.some((c, i) => c?.id !== state.board[i]?.id || c?.mask !== state.board[i]?.mask)
            return apply(next, rewardNote(data, next) || (corrected ? 'Your board now matches the screenshot too.' : ''))
          }
          if (atConsole || state.run) return start(consoleProblem(data))
        }
        if (!data.board && !data.hand && !data.inventory) return start(boardProblem(data))
        source = URL.createObjectURL(blob)
        result = data
        for (const key of keys) {
          if (data[key] && !data[key].partial) selected.add(key)
        }
        preview()
      }
      worker.postMessage(blob)
    } catch {
      failed()
    }
  }
  function boardProblem({ width }) {
    return width < 700 ? problems.small : 'No temple found. Show the whole board with Atziri or the entrance in view.'
  }
  function consoleProblem(data) {
    if (data.hand) return 'These are your own room cards. Paste a screenshot of the Architect’s console.'
    if (!data.board) return boardProblem(data)
    if (data.rewards && state.consoleUsed) return 'You already used this console. Paste again once the run is over.'
    if (data.rewards) return 'The Architect isn’t connected on your board. Check your layout, then paste again.'
    return 'No offered cards or lit tiles found. Select a card in game, then paste again.'
  }
  function rewardNote({ rewards, hidden, uncertain }, { encounter }) {
    const unread = rewards?.items.flatMap((c, i) => (c ? [] : [i + 1])) ?? []
    if (!encounter.cards.length) return 'No offered cards found. Tap the ones you see.'
    if (!encounter.tiles.length)
      return 'No lit tiles found. Select a card in game and paste again, or mark them yourself.'
    if (rewards?.partial) return 'The card list is cut off. Check for missing cards.'
    if (unread.length) return 'Couldn’t read card ' + unread.join(' and ') + '. Tap it in the list.'
    if (hidden.length || uncertain.length) return 'Part of the board is covered. Check for lit tiles there.'
    return ''
  }
  function heading(key, count) {
    const checked = selected.has(key)
    const previous = key === 'board' ? saved.filter(Boolean).length : state[key].length
    const amount = previous && previous !== count ? previous + ' → ' + count : count
    return `<label class="capture-label"><input type="checkbox" data-section="${key}" ${checked ? 'checked' : ''}>${headings[key]} <span>${amount}</span></label>`
  }
  function boardView() {
    if (!result.board) return ''
    const cells = saved.map((prior, i) => {
      const seen = Object.hasOwn(result.board, i)
      const c = seen ? storedTile(base, i, result.board[i]) : prior
      const flagged = result.uncertain.includes(i)
      const covered = !seen && result.hidden.includes(i)
      const title =
        coord(i) + ' · ' + (flagged ? 'Check tile' : covered ? 'Hidden by tooltip' : c ? name(c) : 'Empty')
      const tier = c && rooms[c.id].max > 1 ? '<small>' + (roman[c.t] || '?') + '</small>' : ''
      const contents = (c ? glyph(c.id, c.mask) + tier : '') + (flagged ? '<b>?</b>' : '')
      return action(
        'board:' + i,
        contents,
        'cell ' +
          (c ? 'filled ' : '') +
          (c?.id === 'path' ? 'road ' : '') +
          (c?.converted ? 'rebuilt ' : '') +
          (flagged ? 'check' : seen ? '' : 'unseen'),
        `title="${title}" aria-label="${title}" ${!seen && !flagged && !covered ? 'disabled' : ''}`,
      )
    })
    const count = saved.filter((c, i) => (Object.hasOwn(result.board, i) ? result.board[i] : c)).length
    const unseen = saved.filter(
      (_, i) => !Object.hasOwn(result.board, i) && !result.uncertain.includes(i),
    ).length
    const covered = result.hidden.filter((i) => !Object.hasOwn(result.board, i)).length
    const note = covered
      ? 'Covered tiles stay unchanged. Close the tooltip and paste again for a full scan.'
      : unseen === 1
        ? 'One unseen tile stays unchanged.'
        : unseen + ' unseen tiles stay unchanged.'
    return `<section>${heading('board', count)}
      <div class="board"><div class="grid">
       <div class="chamber">${glyph('atziri')}</div>
       <div class="foyer"><span>Entrance</span></div>${cells.join('')}
      </div></div>
      ${unseen ? '<p class="capture-note">' + note + '</p>' : ''}</section>`
  }
  function tray(key) {
    const group = result[key]
    if (!group) return ''
    const slots = group.items.map((item, i) => {
      const label = !item ? 'Check slot ' + (i + 1) : key === 'hand' ? name(item) : titleOf(item)
      const html = !item
        ? '?'
        : key === 'hand'
          ? glyph(item.id, item.mask)
          : item.startsWith('add:')
            ? medal(item) + glyph(item.slice(4))
            : medal(item)
      return action(key + ':' + i, html, item ? '' : 'check', `title="${label}" aria-label="${label}"`)
    })
    return `<section>${heading(key, slots.length)}
      <div class="capture-slots">${slots.join('')}</div>
      ${group.partial ? '<p class="capture-note">Cropped list. Select to replace the saved list.</p>' : ''}</section>`
  }
  function turnChoice() {
    if (state.phase !== 'review' || !plan) return ''
    if (!finished) return '<p class="capture-note">For the next turn, finish the boss steps first.</p>'
    const label = plan.reroll ? 'I rerolled in game' : 'I followed the plan and finished turn ' + state.turn
    return `<label class="capture-label"><input type="checkbox" id="shotFinished" ${base === finished ? 'checked' : ''}>${label}</label>`
  }
  function cardsOnBoard(seen = {}) {
    return saved.map((prior, i) => (Object.hasOwn(seen, i) ? seen[i] : prior))
  }
  function preview() {
    check = []
    const patch = {}
    for (const key of selected) {
      if (key === 'board') {
        for (const i of result.uncertain) check.push(['board', i])
        patch.board = result.board
      } else {
        patch[key] = result[key].items
        patch[key].forEach((item, i) => {
          if (!item) check.push([key, i])
        })
      }
    }
    if (result.rewards) Object.assign(patch, { rewards: result.rewards, lit: result.lit })
    next = check.length ? null : applyCapture(base, patch)
    const solve =
      next &&
      next !== base &&
      !next.run &&
      next.phase === 'plan' &&
      !next.encounter &&
      (next.hand.length || next.sacrifice) &&
      (!next.rush || bossRoute(next.board).tiles.length)
    const missing = keys
      .filter((k) => !result[k] && !(k === 'hand' && result.rewards))
      .map((k) => headings[k])
      .join(' · ')
    const twoChambers =
      patch.hand?.some((c) => c?.id === 'sacrifice') &&
      cardsOnBoard(patch.board).some((c) => c?.id === 'sacrifice')
    const issue =
      next !== base || !selected.size
        ? ''
        : twoChambers
          ? 'You already have a Sacrificial Chamber. For the red card, choose Sacrifice Room.'
          : 'Check for duplicate chambers or invalid cards.'
    const unclear = selected.has('board') && result.uncertain.length > 15
    const blurry = unclear && (result.width < 700 ? problems.small : problems.unclear)
    const cta = check.length
      ? action('check', 'Check ' + check.length + (check.length === 1 ? ' slot' : ' slots'), 'primary')
      : action(
          'apply',
          solve ? 'Apply &amp; solve' : base.run ? 'Review changes' : 'Apply screenshot',
          'primary',
          next === base ? 'disabled' : solve ? 'data-solve' : '',
        )
    show(
      'Check screenshot',
      `
      <div class="capture-preview">
        ${boardView()}
        <div class="capture-options">
          ${turnChoice()}
          ${tray('hand')}${tray('inventory')}
          ${missing ? '<p class="capture-note">' + missing + ' unchanged</p>' : ''}
          ${issue ? '<p class="warning">' + issue + '</p>' : ''}
          ${blurry ? '<p class="warning">' + blurry + '</p>' : ''}
          <p class="capture-note">Tap a tile or slot to correct it.</p>
        </div>
      </div>
      <div class="capture-actions">
        ${action('restart', 'Try another', 'secondary')}
        ${solve ? action('only', 'Apply only', 'secondary') : ''}
        ${cta}
      </div>`,
    )
    modal.querySelector('.primary:enabled')?.focus({ preventScroll: true })
  }
  function position(key, i) {
    if (key !== 'board') return result[key].positions?.[i]
    const { x, y, dx, dy } = result.geometry
    return {
      x: x + ((i % 9) - Math.floor(i / 9)) * dx,
      y: y + ((i % 9) + Math.floor(i / 9)) * dy,
      size: dx * 2,
    }
  }
  function edit(key, i) {
    const card =
      key === 'board' ? (result.board[i] === undefined ? saved[i] : result.board[i]) : result[key].items[i]
    const label = key === 'board' ? coord(i) : key === 'hand' ? 'Card ' + (i + 1) : 'Medallion ' + (i + 1)
    const ids =
      key === 'board'
        ? i === 76
          ? ['path']
          : Object.keys(rooms).filter((k) => k !== 'sacrificial')
        : [...offered, 'sacrificial']
    const choices =
      key === 'inventory'
        ? [...Object.keys(medallions).filter((k) => k !== 'add'), ...medallionRooms.map((id) => 'add:' + id)]
        : ids
    const id = key === 'inventory' ? card : card?.id
    current = { key, i }
    const option = (id, label) => `<option value="${id}">${label}</option>`
    const options = choices.map((k) => option(k, key === 'inventory' ? titleOf(k) : rooms[k].name))
    show(
      'Check ' + label,
      `
      <div class="capture-edit">
        <canvas width="140" height="140" aria-label="Original slot"></canvas>
        <label>${headings[key]}<select id="shotType">${option('', 'Choose…')}${options.join('')}</select></label>
      </div>
      <div id="shotDetail"></div>
      <div class="capture-actions">
        ${action('back', 'Back', 'secondary')}
        ${key === 'board' ? (i === 76 ? '' : action('clear', 'Empty tile', 'secondary')) : action('clear', 'Remove', 'secondary')}
        ${action('save', 'Done', 'primary')}
      </div>
      ${key === 'board' ? action('keep', 'Keep saved tile', 'small') : ''}`,
    )
    const pos = position(key, i)
    const canvas = modal.querySelector('canvas')
    if (pos) {
      const img = new Image()
      img.onload = () => {
        const scale = img.naturalWidth / result.width
        const size = (pos.size || result.geometry?.dx * 2 || 72) * scale
        canvas
          .getContext('2d')
          .drawImage(img, pos.x * scale - size / 2, pos.y * scale - size / 2, size, size, 0, 0, 140, 140)
      }
      img.src = source
    } else canvas.hidden = true
    modal.querySelector('#shotType').value = id || ''
    details(card)
  }
  const wasRebuilt = (card, i) => !!storedTile(base, i, card).converted
  const picked = () => Number(modal.querySelector('#shotDetail .active')?.dataset.shot.split(':')[1]) || 0
  function checkPath() {
    const { i } = current
    const mask = picked()
    const source = modal.querySelector('#shotSource')
    modal.querySelector('[data-shot="save"]').disabled = !mask
    if (!source || source.dataset.chosen) return
    const card = { ...tile('path', 1, mask || 15), converted: result.board[i]?.converted }
    source.value = wasRebuilt(card, i) ? 'converted' : 'original'
  }
  function details(card) {
    const { key, i } = current
    const id = modal.querySelector('#shotType').value
    const detail = modal.querySelector('#shotDetail')
    modal.querySelector('[data-shot="save"]').disabled = !id
    if (!id || key === 'inventory') detail.innerHTML = ''
    else if (id === 'path') {
      const masks = paths.filter((m) => key !== 'board' || i !== 76 || m & 4)
      detail.innerHTML =
        '<div class="pathlist">' +
        masks
          .map((m) =>
            action(
              'mask:' + m,
              glyph('path', m),
              card?.mask === m ? 'active' : '',
              `title="${pathName(m)}" aria-label="${pathName(m)}" aria-pressed="${card?.mask === m}"`,
            ),
          )
          .join('') +
        '</div>'
      if (key === 'board' && i !== 76) {
        const row = document.createElement('div')
        row.className = 'capture-edit'
        const label = document.createElement('label')
        label.textContent = 'Path type'
        const source = document.createElement('select')
        source.id = 'shotSource'
        source.add(new Option('Path card', 'original'))
        source.add(new Option('Rebuilt after a run', 'converted'))
        label.append(source)
        row.append(label)
        detail.append(row)
      }
      checkPath()
    } else if (key === 'board' && rooms[id].max > 1) {
      const levels = [1, 2, 3, 4].filter((t) => t >= minimum(id) && t <= rooms[id].max)
      detail.innerHTML =
        '<div class="tier"><span>Tier</span>' +
        levels
          .map((t) =>
            action('tier:' + t, roman[t], card?.t === t ? 'active' : '', `aria-pressed="${card?.t === t}"`),
          )
          .join('') +
        '</div>'
      modal.querySelector('[data-shot="save"]').disabled = !levels.includes(card?.t)
    } else detail.innerHTML = ''
  }
  function finishEdit(mode) {
    const { key, i } = current
    const id = modal.querySelector('#shotType').value
    const value = picked()
    const t = id === 'path' ? 1 : value || 1
    const item = mode === 'clear' ? null : key === 'inventory' ? id : tile(id, t, id === 'path' ? value : 15)
    if (key === 'board') {
      if (item?.id === 'path' && i !== 76) {
        const { converted, proven } = result.board[i] ?? {}
        const rebuilt = modal.querySelector('#shotSource').value === 'converted'
        if (typeof converted === 'boolean' || rebuilt !== wasRebuilt(item, i)) item.converted = rebuilt
        if (!rebuilt && proven) item.proven = true
      }
      if (mode === 'keep') delete result.board[i]
      else result.board[i] = item
      result.uncertain = result.uncertain.filter((j) => j !== i)
    } else if (item) result[key].items[i] = item
    else {
      result[key].items.splice(i, 1)
      result[key].positions?.splice(i, 1)
    }
    preview()
  }
  modal.addEventListener(
    'change',
    (event) => {
      const input = event.target
      if (input.type === 'file' && input.files[0]) read(input.files[0])
      else if (input.id === 'shotFinished' && finished) {
        base = input.checked ? finished : state
        saved = base.run ? runLayout(base).board : base.board
        preview()
        modal.querySelector('#shotFinished').focus()
      }
      else if (input.id === 'shotType') details()
      else if (input.id === 'shotSource') input.dataset.chosen = true
      else if (input.dataset.section) {
        if (input.checked) selected.add(input.dataset.section)
        else selected.delete(input.dataset.section)
        preview()
        modal.querySelector('[data-section="' + input.dataset.section + '"]').focus()
      }
    },
    { signal },
  )
  modal.addEventListener(
    'click',
    (event) => {
      const hit = event.target.closest('[data-shot]')
      if (!hit || hit.disabled) return
      const [cmd, value] = hit.dataset.shot.split(':')
      switch (cmd) {
        case 'upload':
          return modal.querySelector('input[type=file]').click()
        case 'clipboard':
          return clipboard()
        case 'restart':
          return openCapture({ state, plan, atConsole, modal, dialog, name, titleOf, roman, apply })
        case 'check':
          return edit(...check[0])
        case 'board':
        case 'hand':
        case 'inventory':
          return edit(cmd, Number(value))
        case 'mask':
        case 'tier':
          for (const choice of hit.parentNode.querySelectorAll('button')) {
            choice.classList.toggle('active', choice === hit)
            choice.setAttribute('aria-pressed', String(choice === hit))
          }
          if (cmd === 'mask') checkPath()
          else modal.querySelector('[data-shot="save"]').disabled = false
          return
        case 'save':
        case 'keep':
        case 'clear':
          return finishEdit(cmd)
        case 'back':
          return preview()
        case 'only':
        case 'apply':
          if (!next || next === base) return
          modal.close()
          apply(
            hit.hasAttribute('data-solve') ? { ...next, phase: 'review', redraw: 0 } : next,
            next.encounter?.kind === 'console' ? rewardNote(result, next) : '',
          )
      }
    },
    { signal },
  )
  modal.addEventListener('dragover', (event) => event.preventDefault(), { signal })
  modal.addEventListener(
    'drop',
    (event) => {
      event.preventDefault()
      const image = event.dataTransfer.files[0]
      if (image) openCapture({ state, plan, file: image, atConsole, modal, dialog, name, titleOf, roman, apply })
    },
    { signal },
  )
  if (file) read(file)
  else start()
}
