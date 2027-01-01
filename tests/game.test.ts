import { env } from 'cloudflare:workers'
import {
  createExecutionContext,
  waitOnExecutionContext,
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from 'cloudflare:test'
import { it, expect } from 'vitest'
import worker from '../worker'
import type { Env, Round } from '../worker/model'
import type { Feed, RoomSummary, RoomView } from '../shared/game'

const bindings = env as unknown as Env
async function api(path: string, headers: Record<string, string> = {}, data?: unknown) {
  const ctx = createExecutionContext()
  const result = await worker.fetch(
    new Request('https://number.openserve.cloud/api/' + path, {
      headers: { 'content-type': 'application/json', ...headers },
      method: data ? 'POST' : 'GET',
      body: JSON.stringify(data),
    }),
    bindings,
    ctx,
  )
  await waitOnExecutionContext(ctx)
  return result
}
const admin = (data?: unknown) =>
  api('admin', { authorization: 'Bearer ' + bindings.ADMIN_TOKEN }, data)
async function create(size: number) {
  const r = await admin({ action: 'create', size })
  return (await r.json<RoomSummary>()).id
}
async function user(i: number) {
  const session = await api('session')
  const cookie = session.headers.get('set-cookie')!.split(';')[0]
  return { cookie, 'CF-Connecting-IP': '192.0.2.' + i }
}
type User = Awaited<ReturnType<typeof user>>
const pick = (who: User, id: number, number: number, round = 1) =>
  api('rooms/' + id, who, { name: '玩家' + who['CF-Connecting-IP'].split('.').pop(), round, number })

async function listen<T>(who: User, path: string) {
  const res = await api(path, { ...who, upgrade: 'websocket' })
  expect(res.status).toBe(101)
  const ws = res.webSocket!
  const messages: T[] = []
  ws.addEventListener('message', (e) => {
    messages.push(JSON.parse(String(e.data)))
  })
  ws.accept()
  await expect.poll(() => messages.length).toBeGreaterThan(0)
  return { messages, latest: () => messages.at(-1), close: () => ws.close() }
}

it('creates only the three empty official rooms, requires admin secret and validates sizes', async () => {
  expect((await api('admin')).status).toBe(401)
  await expect((await admin()).json<RoomSummary[]>()).resolves.toMatchObject([
    { id: 1, size: 20, count: 0 },
    { id: 2, size: 50, count: 0 },
    { id: 3, size: 100, count: 0 },
  ])
  expect((await admin({ action: 'create', size: 101 })).status).toBe(400)
  expect((await admin({ action: 'create', size: 2.3 })).status).toBe(400)
  expect((await api('session', { origin: 'https://another.example' })).status).toBe(403)
})

it('keeps private locked picks across eviction and rejects duplicate player and IP', async () => {
  const id = await create(3)
  const a = await user(1),
    b = await user(1)
  expect((await pick(a, id, 4)).status).toBe(409)
  expect((await pick(a, id, 2)).status).toBe(200)
  const stub = bindings.ROOMS.getByName(String(id))
  await evictDurableObject(stub)
  const stored = await runInDurableObject(stub, (_, ctx) => ctx.storage.kv.get<Round>('round'))
  expect(JSON.stringify(stored)).not.toContain('192.0.2.')
  const own = await listen<RoomView>(a, 'rooms/' + id)
  const guest = await listen<RoomView>(b, 'rooms/' + id)
  expect(own.latest()).toMatchObject({ mine: 2, count: 1 })
  expect(guest.latest()).toMatchObject({ mine: null, ipUsed: true, count: 1 })
  expect(JSON.stringify(guest.latest())).not.toMatch(/ipHash|picks|玩家/)
  expect((await pick(b, id, 1)).status).toBe(409)
  expect((await pick({ ...a, 'CF-Connecting-IP': '192.0.2.8' }, id, 3)).status).toBe(409)
  expect((await pick(b, 1, 2)).status).toBe(200)
  own.close()
  guest.close()
})

it('settles collisions as zero, pays a disconnected winner, resizes next round and accumulates', async () => {
  const id = await create(3)
  const [a, b, c] = await Promise.all([user(11), user(12), user(13)])
  const feed = await listen<Feed>(a, 'lobby')
  const room = await listen<RoomView>(a, 'rooms/' + id)
  await pick(c, id, 3)
  await admin({ action: 'resize', id, size: 2 })
  await expect.poll(room.latest).toMatchObject({ size: 3, count: 1, nextSize: 2 })
  await pick(a, id, 2)
  await pick(b, id, 2)
  await expect
    .poll(room.latest)
    .toMatchObject({ size: 2, count: 0, round: 2, mine: null, last: { counts: [0, 2, 1] } })
  await expect.poll(feed.latest).toMatchObject({ type: 'wallet', coins: 0, receipts: [{ number: 2 }] })
  const back = await listen<Feed>(c, 'lobby')
  await expect
    .poll(back.latest)
    .toMatchObject({ type: 'wallet', coins: 30000, receipts: [{ number: 3 }] })
  await pick(a, id, 1, 2)
  await pick(c, id, 2, 2)
  await expect.poll(back.latest).toMatchObject({ type: 'wallet', coins: 50000 })
  expect(back.messages.filter((m) => m.type === 'lobby').at(-1)?.leaders[0]).toEqual({
    name: '玩家13',
    coins: 50000,
  })
  room.close()
  feed.close()
  back.close()
})

it('accepts just one concurrent last pick and never replays it into the next round', async () => {
  const id = await create(2)
  const people = await Promise.all(Array.from({ length: 12 }, (_, i) => user(i + 20)))
  const viewer = await listen<RoomView>(people[0], 'rooms/' + id)
  await pick(people[0], id, 2)
  const responses = await Promise.all(people.slice(1).map((p) => pick(p, id, 1)))
  expect(responses.filter((r) => r.status === 200)).toHaveLength(1)
  expect(responses.filter((r) => r.status === 409)).toHaveLength(10)
  await expect.poll(viewer.latest).toMatchObject({ round: 2, count: 0, last: { counts: [1, 1] } })
  viewer.close()
})

it('removes a closed room and notifies its player after reconnecting', async () => {
  const id = await create(20)
  const a = await user(44)
  const feed = await listen<Feed>(a, 'lobby')
  await pick(a, id, 13)
  await expect.poll(feed.latest).toMatchObject({
    type: 'lobby',
    rooms: expect.arrayContaining([expect.objectContaining({ id, count: 1 })]),
  })
  feed.close()
  await admin({ action: 'close', id })
  const again = await listen<Feed>(a, 'lobby')
  await expect
    .poll(again.latest)
    .toMatchObject({ type: 'wallet', coins: 0, receipts: [{ type: 'closed', id, number: 13 }] })
  await expect((await admin()).json<RoomSummary[]>()).resolves.not.toContainEqual(
    expect.objectContaining({ id }),
  )
  expect((await pick(a, id, 4)).status).toBe(410)
  again.close()
})

it('finishes a 100-seat room with a full histogram and a 1,000,000 coin winner', async () => {
  const id = await create(100)
  const users = await Promise.all(Array.from({ length: 100 }, (_, i) => user(i + 100)))
  const observer = await listen<RoomView>(users[99], 'rooms/' + id)
  const wallet = await listen<Feed>(users[99], 'lobby')
  const results = await Promise.all(users.map((who, i) => pick(who, id, i === 0 ? 2 : i + 1)))
  expect(results.every((r) => r.ok)).toBe(true)
  await expect.poll(observer.latest).toMatchObject({ round: 2, count: 0 })
  expect(observer.latest()?.last?.counts).toEqual([0, 2, ...Array(98).fill(1)])
  await expect.poll(wallet.latest).toMatchObject({ type: 'wallet', coins: 1_000_000 })
  observer.close()
  wallet.close()
}, 15000)

it('recovers queued delivery via alarm and does not pay twice on redelivery', async () => {
  const id = await create(2)
  const a = await user(214)
  const room = bindings.ROOMS.getByName(String(id))
  const player = a.cookie.split('=')[1]
  const event = {
    room: { id, round: 2, count: 0, size: 2, nextSize: null, closed: false },
    revision: 1,
    end: {
      draw: { id, round: 1, size: 2, counts: [1, 1] },
      entries: [{ player, name: '流星', number: 2 }],
    },
  }
  await runInDurableObject(room, async (_, ctx) => {
    ctx.storage.kv.put('out:0000000000000001', event)
    await ctx.storage.setAlarm(Date.now() + 10000)
  })
  expect(await runDurableObjectAlarm(room)).toBe(true)
  const lobby = bindings.LOBBY.getByName('official')
  await lobby.applyUpdate(event)
  expect((await lobby.dashboard(0)).games.filter((g) => g.id === id)).toHaveLength(1)
  const feed = await listen<Feed>(a, 'lobby')
  await expect.poll(feed.latest).toMatchObject({ type: 'wallet', coins: 20000 })
  expect(
    await runInDurableObject(room, (_, ctx) => ctx.storage.kv.get('out:0000000000000001')),
  ).toBeUndefined()
  feed.close()
})

it('preserves a closure notice even when another room pays while offline', async () => {
  const [a, b] = await Promise.all([user(220), user(221)])
  const first = await create(2),
    second = await create(2)
  await pick(a, first, 1)
  await pick(a, second, 2)
  await admin({ action: 'close', id: first })
  await pick(b, second, 1)
  const feed = await listen<Feed>(a, 'lobby')
  await expect.poll(feed.latest).toMatchObject({
    type: 'wallet',
    coins: 20000,
    receipts: expect.arrayContaining([
      expect.objectContaining({ type: 'closed', id: first }),
      expect.objectContaining({ type: 'draw', id: second }),
    ]),
  })
  feed.close()
})

it('deduplicates sessions, protects picks, enforces reversible bans and audits draws', async () => {
  const id = await create(2),
    a = await user(31),
    b = await user(32)
  const ops = async () =>
    (await api('admin?ops', { authorization: 'Bearer ' + bindings.ADMIN_TOKEN })).json<
      import('../shared/ops').Ops
    >()
  expect((await api('admin?ops')).status).toBe(401)
  const baseline = (await ops()).visits[0]?.total ?? 0
  const x = await listen(a, 'lobby'),
    y = await listen(a, 'lobby')
  await pick(a, id, 2)
  await pick(a, id, 1)
  const data = await ops()
  expect(data.online).toBe(1)
  expect(data.visits[0].total).toBe(baseline + 1)
  expect(JSON.stringify({ ...data, games: data.games.filter((g) => g.id === id) })).not.toMatch(
    /192\.0\.2|number|ipHash/,
  )
  expect(JSON.stringify(data)).not.toContain(a.cookie.split('=')[1])
  const alias = data.people[0].alias
  expect(data.people[0].errors).toBe(1)
  expect((await api('admin', {}, { action: 'ban', alias })).status).toBe(401)
  expect((await admin({ action: 'ban', alias })).status).toBe(200)
  expect((await pick(a, 2, 2)).status).toBe(403)
  await admin({ action: 'allow', alias })
  expect((await pick(a, 2, 2)).status).toBe(200)
  await pick(b, id, 1)
  await expect.poll(async () => (await ops()).games[0]?.draw?.counts).toEqual([1, 1])
  expect((await ops()).audit).toHaveLength(2)
  x.close()
  y.close()
})

async function alterStats(sql: string) {
  await runInDurableObject(bindings.LOBBY.getByName('official'), (_, ctx) => {
    ctx.storage.sql.exec(sql)
  })
}

it('keeps lobby and picks available during visit errors, but fails closed on ban lookup errors', async () => {
  const id = await create(2),
    a = await user(91)
  await alterStats('ALTER TABLE visits RENAME TO visits_offline')
  try {
    const feed = await listen<Feed>(a, 'lobby')
    expect((await pick(a, id, 1)).status).toBe(200)
    expect((await pick(a, id, 2)).status).toBe(409)
    feed.close()
  } finally {
    await alterStats('ALTER TABLE visits_offline RENAME TO visits')
  }
  const b = await user(92)
  await alterStats('ALTER TABLE visitors RENAME COLUMN blocked TO disabled')
  try {
    await expect(pick(b, id, 2)).rejects.toThrow()
  } finally {
    await alterStats('ALTER TABLE visitors RENAME COLUMN disabled TO blocked')
  }
  const view = await listen<RoomView>(b, 'rooms/' + id)
  expect(view.latest()).toMatchObject({ round: 1, count: 1, mine: null })
  view.close()
})

it('preserves successful last pick, credits and receipts when both profile and history writes fail', async () => {
  const id = await create(2),
    a = await user(93),
    b = await user(94)
  const feed = await listen<Feed>(b, 'lobby')
  expect((await pick(a, id, 1)).status).toBe(200)
  await alterStats(
    'ALTER TABLE visitors RENAME COLUMN name TO unavailable; ALTER TABLE games RENAME TO games_offline',
  )
  try {
    expect((await pick(b, id, 2)).status).toBe(200)
    await expect
      .poll(feed.latest)
      .toMatchObject({ type: 'wallet', coins: 20000, receipts: [{ id, number: 2, round: 1 }] })
  } finally {
    await alterStats(
      'ALTER TABLE visitors RENAME COLUMN unavailable TO name; ALTER TABLE games_offline RENAME TO games',
    )
  }
  feed.close()
  const lobby = bindings.LOBBY.getByName('official')
  await lobby.applyUpdate({
    revision: 2,
    room: (await lobby.getRoom(id))!,
    end: {
      draw: { id, round: 1, size: 2, counts: [1, 1] },
      entries: [{ player: b.cookie.split('=')[1], number: 2, name: '重投' }],
    },
  })
  const again = await listen<Feed>(b, 'lobby')
  await expect
    .poll(again.latest)
    .toMatchObject({ type: 'wallet', coins: 20000, receipts: [{ id, number: 2, round: 1 }] })
  expect((await lobby.dashboard(0)).games.some((g) => g.id === id)).toBe(false)
  again.close()
})

it('counts two sessions on one network, deduplicates reconnects and leaves absent city unknown', async () => {
  const lobby = bindings.LOBBY.getByName('official')
  const before = (await lobby.dashboard(0)).visits[0]?.total ?? 0
  const a = await user(95),
    b = await user(95)
  for (const who of [a, a, b]) (await listen(who, 'lobby')).close()
  const data = await lobby.dashboard(0)
  expect(data.visits[0].total).toBe(before + 2)
  const [first, second] = data.people
  expect(first.city).toBeNull()
  expect(first.network).toBeTruthy()
  expect(first.network).toBe(second.network)
  expect(first.alias).not.toBe(second.alias)
})
