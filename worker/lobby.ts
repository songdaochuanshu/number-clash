import type { Ops } from '../shared/ops'
import { DurableObject } from 'cloudflare:workers'
import { reward, type Feed, type Receipt, type RoomSummary } from '../shared/game'
import { initial, type Env, type Update } from './model'
import { heartbeat, send, subscribe } from './sockets'

export class Lobby extends DurableObject<Env> {
  private get db() {
    return this.ctx.storage.sql
  }
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    heartbeat(ctx)
    this.db.exec(`CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY, revision INTEGER DEFAULT 0, data TEXT NOT NULL, closed INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS players (
      player TEXT PRIMARY KEY, name TEXT NOT NULL, coins INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS receipts (
      player TEXT NOT NULL, room INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(player, room)
    );
    CREATE TABLE IF NOT EXISTS visitors(player TEXT PRIMARY KEY,alias TEXT UNIQUE,name TEXT,network TEXT,city TEXT,seen INTEGER,blocked INTEGER DEFAULT 0,errors INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS recent ON visitors(blocked DESC,seen DESC);
    CREATE TABLE IF NOT EXISTS visits(day TEXT,player TEXT,PRIMARY KEY(day,player));
    CREATE TABLE IF NOT EXISTS games(time INTEGER,data TEXT);
    CREATE TABLE IF NOT EXISTS audit(alias TEXT,time INTEGER,blocked INTEGER);
    CREATE INDEX IF NOT EXISTS richest ON players(coins DESC, player);`)
    if (!this.db.exec('SELECT id FROM rooms LIMIT 1').toArray().length) {
      this.ctx.storage.transactionSync(() => [20, 50, 100].forEach((size) => this.insert(size)))
    }
  }

  visit(player: string, network: string | null, city: string | null) {
    const now = Date.now()
    this.db.exec(
      `INSERT INTO visitors(player,alias,network,city,seen) VALUES(?,?,?,?,?)
      ON CONFLICT(player) DO UPDATE SET network=excluded.network,city=excluded.city,seen=excluded.seen`,
      player,
      crypto.randomUUID(),
      network,
      city,
      now,
    )
    this.db.exec("INSERT OR IGNORE INTO visits VALUES(date('now'),?)", player)
    this.scheduleCleanup()
  }
  private scheduleCleanup() {
    if (!this.cleanupScheduled) {
      this.cleanupScheduled = true
      this.ctx.waitUntil(
        this.ctx.storage
          .getAlarm()
          .then((existing) =>
            existing === null ? this.ctx.storage.setAlarm(Date.now() + 86400000) : undefined,
          )
          .catch(() => {
            this.cleanupScheduled = false
          }),
      )
    }
  }
  private cleanupScheduled = false
  alarm() {
    this.cleanupScheduled = false
    this.db.exec(`DELETE FROM visits WHERE day<date('now','-6 days');
    DELETE FROM visitors WHERE blocked=0 AND seen<unixepoch('now','-30 days')*1000;
    DELETE FROM games WHERE time<unixepoch('now','-30 days')*1000;
    DELETE FROM audit WHERE time<unixepoch('now','-90 days')*1000;`)
    if (
      this.db
        .exec(
          'SELECT 1 FROM visitors UNION ALL SELECT 1 FROM games UNION ALL SELECT 1 FROM audit LIMIT 1',
        )
        .toArray().length
    ) {
      this.cleanupScheduled = true
      return this.ctx.storage.setAlarm(Date.now() + 86400000)
    }
  }
  moderate(alias: string, blocked: boolean) {
    return this.ctx.storage.transactionSync(() => {
      if (
        !this.db.exec(
          'UPDATE visitors SET blocked=?,errors=0 WHERE alias=? AND blocked<>?',
          +blocked,
          alias,
          +blocked,
        ).rowsWritten
      )
        return false
      this.db.exec('INSERT INTO audit VALUES(?,?,?)', alias, Date.now(), +blocked)
      return true
    })
  }
  blocked(player: string) {
    return !!this.db.exec('SELECT 1 FROM visitors WHERE player=? AND blocked=1', player).toArray()
      .length
  }
  record(player: string, name: string, duplicate: boolean) {
    if (duplicate) this.db.exec('UPDATE visitors SET errors=errors+1 WHERE player=?', player)
    else this.db.exec('UPDATE visitors SET name=? WHERE player=?', name, player)
  }
  async dashboard(page: number): Promise<Ops> {
    const active = new Set(this.ctx.getWebSockets().map((ws) => ws.deserializeAttachment().player))
    const people = this.db
      .exec<Omit<Ops['people'][number], 'online'> & { player: string }>(
        `
      SELECT v.player,v.alias,coalesce(v.name,p.name) name,v.city,v.network,v.seen,v.blocked,v.errors,coalesce(p.coins,0) coins
      FROM visitors v LEFT JOIN players p USING(player)
      ORDER BY blocked DESC,seen DESC LIMIT 100 OFFSET ?`,
        page * 100,
      )
      .toArray()
      .map(({ player, ...row }) => ({ ...row, online: active.has(player) }))
    const visits = this.db
      .exec<Ops['visits'][number]>(
        `SELECT day,count(*) total FROM visits WHERE day>=date('now','-6 days') GROUP BY day`,
      )
      .toArray()
    const games = this.db
      .exec<{ data: string }>('SELECT data FROM games ORDER BY rowid DESC LIMIT 50')
      .toArray()
      .map((r) => JSON.parse(r.data))
    const audit = this.db
      .exec<Ops['audit'][number]>('SELECT * FROM audit ORDER BY rowid DESC LIMIT 100')
      .toArray()
    const rooms = await Promise.all(
      this.rooms().map(async (r) => ({
        ...r,
        online: await this.env.ROOMS.getByName(String(r.id)).online(),
      })),
    )
    return { rooms, people, online: active.size, visits, games, audit }
  }
  private insert(size: number) {
    const id = this.db.exec<{ id: number }>('SELECT coalesce(max(id),0)+1 AS id FROM rooms').one().id
    const room = initial(id, size)
    this.db.exec('INSERT INTO rooms(id,data) VALUES(?,?)', id, JSON.stringify(room))
    return room
  }

  create(size: number) {
    const room = this.insert(size)
    this.broadcast()
    return room
  }

  rooms(): RoomSummary[] {
    return this.db
      .exec<{ data: string }>('SELECT data FROM rooms WHERE closed=0 ORDER BY id')
      .toArray()
      .map((r) => JSON.parse(r.data))
  }

  getRoom(id: number): RoomSummary | null {
    const [row] = this.db.exec<{ data: string }>('SELECT data FROM rooms WHERE id=? AND closed=0', id)
    return row ? JSON.parse(row.data) : null
  }

  private feed(): Feed {
    const leaders = this.db
      .exec<{ name: string; coins: number }>(
        'SELECT name,coins FROM players WHERE coins>0 ORDER BY coins DESC,player LIMIT 50',
      )
      .toArray()
    return { type: 'lobby', rooms: this.rooms(), leaders }
  }

  private wallet(player: string): Feed {
    const [row] = this.db.exec<{ coins: number }>('SELECT coins FROM players WHERE player=?', player)
    // The newest receipt per room survives disconnection and events in other rooms.
    const receipts = this.db
      .exec<{ data: string }>('SELECT data FROM receipts WHERE player=?', player)
      .toArray()
      .map((r) => JSON.parse(r.data))
    return { type: 'wallet', coins: row?.coins ?? 0, receipts }
  }

  private broadcast() {
    const data = this.feed()
    for (const ws of this.ctx.getWebSockets()) send(ws, data)
  }

  fetch(request: Request) {
    const player = request.headers.get('player')!
    return subscribe(this.ctx, { player }, this.feed(), this.wallet(player))
  }

  webSocketMessage(ws: WebSocket) {
    ws.close(1008, 'Read only')
  }

  applyUpdate({ room, revision, end }: Update) {
    // Each room drains in revision order. Reject duplicate deliveries in the
    // same transaction that credits the winners, including after a lost ACK.
    const changed = this.ctx.storage.transactionSync(() => {
      const row = this.db
        .exec<{ revision: number }>('SELECT revision FROM rooms WHERE id=?', room.id)
        .one()
      if (revision <= row.revision) return false
      if (revision !== row.revision + 1) throw new Error('Missing room update')
      this.db.exec(
        'UPDATE rooms SET data=?, revision=?, closed=? WHERE id=?',
        JSON.stringify(room),
        revision,
        +room.closed,
        room.id,
      )
      if (end) {
        for (const { player, name, number } of end.entries) {
          const receipt: Receipt = end.draw
            ? { type: 'draw', id: room.id, round: end.draw.round, number, draw: end.draw }
            : { type: 'closed', id: room.id, round: room.round, number }
          this.db.exec(
            `INSERT INTO players(player,name,coins) VALUES (?,?,?)
            ON CONFLICT(player) DO UPDATE SET name=excluded.name,coins=players.coins+excluded.coins`,
            player,
            name,
            end.draw ? reward(end.draw, number) : 0,
          )
          this.db.exec(
            'INSERT OR REPLACE INTO receipts(player,room,data) VALUES(?,?,?)',
            player,
            room.id,
            JSON.stringify(receipt),
          )
        }
      }
      return true
    })
    if (!changed) return
    this.broadcast()
    for (const { player } of end?.entries ?? []) {
      for (const ws of this.ctx.getWebSockets(player)) send(ws, this.wallet(player))
    }
    // Only accepted revisions reach here. A missing history row is preferable
    // to rolling back credits or withholding receipts on a reporting failure.
    if (end) {
      try {
        this.ctx.storage.transactionSync(() => {
          const { draw, entries } = end
          const time = Date.now()
          const scores = draw
            ? entries.map(({ name, number }) => ({ name, number, coins: reward(draw, number) }))
            : []
          this.db.exec(
            'INSERT INTO games VALUES(?,?)',
            time,
            JSON.stringify({ id: room.id, round: draw?.round ?? room.round, time, draw, scores }),
          )
          this.db.exec(
            'DELETE FROM games WHERE rowid <= (SELECT rowid FROM games ORDER BY rowid DESC LIMIT 1 OFFSET 200)',
          )
        })
        this.scheduleCleanup()
      } catch {
        console.warn('Game history unavailable')
      }
    }
  }
}
