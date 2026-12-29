import { atlasRules, exposedRewards, forecast, linked, reachable, vulnerableSpies } from './engine.mjs'
import { biomes, rooms } from './rooms.mjs'
import { bossRoute, doorRooms, doorsNeed, lockedDoors } from './rush.mjs'
import { beginRun, medallions, skipFight } from './state.mjs'
import { medallionWorth, spareBelow } from './wishes.mjs'

const entrance = 76
const mostRooms = 3
const roomCost = 4
const tileCost = 1
const early = ['upgrade', 'add']
const late = ['add', 'reward', 'extra', 'waystone']
const drops = {
  commander: [early, ['add', 'waystone']],
  smithy: [early, late],
  spymaster: [early, ['add', 'reroll']],
  legion: [early, late],
  surgeon: [early, late],
  alchemy: [early, late],
  thaumaturge: [early, ['add', 'reward', 'extra', 'reroll']],
  golem: [early, ['upgrade', 'add', 'reroll']],
  sacrifice: [early, late],
}
const rarely = new Set(['alchemy', 'thaumaturge'])
const isRoom = (c) => c.id !== 'path'
const isDoor = (c) => lockedDoors.includes(c.id)
const isTrap = (c) => c.id === 'alchemy' && c.t >= 3
const dropsOf = (c) => drops[c.id]?.[Number(c.t >= 3)] ?? []
const chance = (c) => (c.t >= 3 ? 1 : 0.5) * (rarely.has(c.id) ? 0.5 : 1)

export function lootRooms(state, board) {
  const active = reachable(board)
  const rewards = exposedRewards(board, active).filter((i) => !isDoor(board[i]) && !biomes.includes(board[i].id))
  const forges = [...active].filter((i) => !state.rush && board[i].id === 'smithy' && board[i].t >= 3)
  const inFront = reachable(board.map((c) => (c?.id === 'architect' ? null : c)))
  const all = [...rewards, ...forges]
  return { loot: all.filter((i) => inFront.has(i)), beyond: all.filter((i) => !inFront.has(i)) }
}

function waysFrom(board, walked, closed) {
  const cost = new Map([...walked].map((i) => [i, 0]))
  const from = new Map()
  const queue = [...walked]
  for (const i of queue)
    for (const j of linked(board, i)) {
      const next = cost.get(i) + (isRoom(board[j]) ? roomCost : tileCost)
      if (closed(board[j]) || next >= (cost.get(j) ?? Infinity)) continue
      cost.set(j, next)
      from.set(j, i)
      queue.push(j)
    }
  return [...from.keys()].map((i) => {
    const way = []
    for (let j = i; !walked.has(j); j = from.get(j)) way.unshift(j)
    return { i, way, cost: cost.get(i) }
  })
}

const roomsIn = (board, tiles) => [...tiles].filter((i) => isRoom(board[i]))

function bestRooms(board, worth, begin) {
  let best = { value: 0, walked: begin }
  const seen = new Set()
  function add(walked, value) {
    if (value > best.value) best = { value, walked }
    const left = mostRooms - roomsIn(board, walked).length
    if (left <= 0) return
    for (const { i, way, cost } of waysFrom(board, walked, (c) => isDoor(c) || isTrap(c))) {
      const fresh = roomsIn(board, way)
      if (!worth(i) || fresh.length > left) continue
      const next = new Set([...walked, ...way])
      const key = roomsIn(board, next).sort((a, b) => a - b).join()
      if (seen.has(key)) continue
      seen.add(key)
      add(next, value + fresh.reduce((sum, j) => sum + worth(j), 0) - cost)
    }
  }
  add(begin, 0)
  return best.walked
}

function openDoor(board, worth, begin) {
  let walked = begin
  const need = doorRooms(board)
  const rank = ({ i, cost }) => worth(i) - cost
  for (let left = need - roomsIn(board, walked).length; left > 0; left = need - roomsIn(board, walked).length) {
    const [next] = waysFrom(board, walked, isDoor)
      .filter(({ i, way }) => isRoom(board[i]) && roomsIn(board, way).length <= left)
      .sort((a, b) => isTrap(board[a.i]) - isTrap(board[b.i]) || rank(b) - rank(a))
    if (!next) break
    walked = new Set([...walked, ...next.way])
  }
  return walked
}

function withLoot(board, loot, begin, boss) {
  const barriers = [(c) => isDoor(c) || isTrap(c), isDoor]
  if (!boss) barriers.push((c) => c.id === 'architect')
  return loot.reduce((walked, i) => {
    if (walked.has(i)) return walked
    const ways = barriers.map((closed) => waysFrom(board, walked, closed).find((next) => next.i === i)?.way)
    return new Set([...walked, ...(ways.find(Boolean) ?? [])])
  }, begin)
}

function walkingOrder(board, walked, road = new Set()) {
  const behind = new Map([[entrance, []]])
  for (const [i, next] of behind)
    for (const j of linked(board, i)) {
      if (!walked.has(j) || behind.has(j)) continue
      next.push(j)
      behind.set(j, [])
    }
  const depth = (i) => (road.has(i) ? Infinity : 1 + Math.max(0, ...behind.get(i).map(depth)))
  const shallowFirst = (a, b) => (depth(a) === depth(b) ? 0 : depth(a) - depth(b))
  const visit = (i) => [i, ...behind.get(i).sort(shallowFirst).flatMap(visit)]
  return roomsIn(board, visit(entrance))
}

function medallionRoom(state, plan, board) {
  const value = medallionWorth(state, plan)
  const dead = vulnerableSpies(board, reachable(board), atlasRules(state).cap)
  const wanted = (kind) => value(kind) >= spareBelow
  function worth(i) {
    const kinds = dropsOf(board[i])
    if (!kinds.some(wanted) || dead.includes(i) || isTrap(board[i])) return 0
    return (chance(board[i]) * kinds.reduce((sum, kind) => sum + value(kind), 0)) / kinds.length
  }
  function reason(i) {
    const kinds = dropsOf(board[i]).filter(wanted)
    const names = kinds.sort((a, b) => value(b) - value(a)).map((kind) => medallions[kind][0])
    return 'Can drop ' + [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' or ') + '.'
  }
  return { worth, reason }
}

function lootReason({ id, t }) {
  if (id !== 'smithy') return 'Connected reward rooms usually disappear when you leave, even unopened.'
  return t === 4 ? 'Take the Vaal Infuser and kill the boss for more.' : 'Take the Vaal Infuser to sell.'
}

function bossToFight(state, board) {
  const { step } = beginRun(board, state)
  return step === 'update' || skipFight(board, state, step) ? undefined : step
}

export function roomsToRun(state, plan, board = plan.board) {
  if (state.run?.atziri || state.run?.architectDefeated) return null
  if (!state.rush && forecast(board, state.farm).stage === 'Farming') return null
  const goal = bossToFight(state, board)
  const locked = goal && doorsNeed(board) > 0
  if (locked && goal === 'atziri') return null
  const boss = locked ? undefined : goal
  const { worth, reason } = medallionRoom(state, plan, board)
  const { loot } = lootRooms(state, board)
  const target = boss === 'architect' ? board.map((c) => (c?.id === 'access' ? null : c)) : board
  const route = new Set(boss ? bossRoute(target).tiles : [entrance])
  const road = reachable(board.map((c, i) => (c && route.has(i) && !isDoor(c) ? c : null)))
  const visited = withLoot(board, loot, road, boss)
  const drop = (i) => !boss && !state.rush && worth(i) > 0
  const best = state.rush ? visited : bestRooms(board, worth, visited)
  const list = walkingOrder(board, boss ? openDoor(board, worth, visited) : best, boss && road).map((i) => {
    if (loot.includes(i)) return { i, reason: lootReason(board[i]) }
    if (drop(i)) return { i, reason: reason(i) }
    const why = isTrap(board[i]) ? 'Running it can cost you the Lab.' : boss ? 'It counts for the door.' : 'It’s on the way.'
    return { i, small: true, reason: rooms[board[i].id].name + '. ' + why }
  })
  return { boss, rooms: list }
}
