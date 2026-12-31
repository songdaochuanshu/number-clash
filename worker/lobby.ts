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
    CREATE INDEX IF NOT EXISTS richest ON players(coins DESC, player);`)
    if (!this.db.exec('SELECT id FROM rooms LIMIT 1').toArray().length) {
      this.ctx.storage.transactionSync(() => [20, 50, 100].forEach((size) => this.insert(size)))
    }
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
  }
}
