import { env } from 'cloudflare:workers'
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { it, expect } from 'vitest'
import worker from '../worker'
import type { Env, Round } from '../worker/model'
import type { Feed, RoomSummary, RoomView } from '../shared/game'

const bindings = env as unknown as Env
function api(path: string, headers: Record<string, string> = {}, data?: unknown) {
  return worker.fetch(
    new Request('https://number.openserve.cloud/api/' + path, {
      headers: { 'content-type': 'application/json', ...headers },
      method: data ? 'POST' : 'GET',
      body: JSON.stringify(data),
    }),
    bindings,
  )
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
  await bindings.LOBBY.getByName('official').applyUpdate(event)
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
