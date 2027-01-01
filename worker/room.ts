import { DurableObject } from 'cloudflare:workers'
import type { RoomSummary } from '../shared/game'
import {
  finish,
  summary,
  view,
  type Env,
  type Identity,
  type Pick,
  type Round,
  type Update,
} from './model'
import { heartbeat, send, subscribe } from './sockets'

export class Room extends DurableObject<Env> {
  private sending = false
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    heartbeat(ctx)
  }

  private state(seed: RoomSummary): Round {
    return this.ctx.storage.kv.get<Round>('round') ?? { ...seed, revision: 0, picks: [], last: null }
  }

  online() {
    return new Set(this.ctx.getWebSockets().map((ws) => ws.deserializeAttachment().player)).size
  }
  fetch(request: Request) {
    const who: Identity = JSON.parse(request.headers.get('identity')!)
    const seed: RoomSummary = JSON.parse(request.headers.get('seed')!)
    return subscribe(this.ctx, who, view(this.state(seed), who))
  }

  webSocketMessage(ws: WebSocket) {
    ws.close(1008, 'Read only')
  }

  pick(seed: RoomSummary, round: number, pick: Pick) {
    const state = this.state(seed)
    if (state.closed) return '房间已关闭'
    if (round !== state.round) return '这一局已开奖，请在新一局重新选数'
    if (!Number.isInteger(pick.number) || pick.number < 1 || pick.number > state.size)
      return '数字超出本局范围'
    if (state.picks.some((p) => p.player === pick.player)) return '你已锁定数字'
    if (state.picks.some((p) => p.ipHash === pick.ipHash)) return '同一 IP 本局只能选一次'

    // No await from checking the round to persisting the new state. The last
    // pick and the next round are one write, so late requests cannot roll over.
    state.picks.push(pick)
    state.count++
    this.commit(state, state.count === state.size ? finish(state) : undefined)
    return null
  }

  configure(seed: RoomSummary, size: number | null) {
    const state = this.state(seed)
    if (state.closed) return null
    if (size === null) state.closed = true
    else state.nextSize = size === state.size ? null : size
    this.commit(state, state.closed ? finish(state) : undefined)
    return summary(state)
  }

  private commit(state: Round, end?: Update['end']) {
    const revision = ++state.revision
    const event: Update = { room: summary(state), revision, end }
    const storage = this.ctx.storage
    storage.transactionSync(() => {
      storage.kv.put('round', state)
      storage.kv.put('out:' + String(revision).padStart(16, '0'), event)
    })
    // Retry even if the room goes idle or is evicted before the lobby replies.
    this.ctx.waitUntil(storage.setAlarm(Date.now() + 10000))
    this.ctx.waitUntil(this.flush())
    for (const ws of this.ctx.getWebSockets()) send(ws, view(state, ws.deserializeAttachment()))
  }

  private async flush() {
    if (this.sending) return
    this.sending = true
    const { kv } = this.ctx.storage
    try {
      const lobby = this.env.LOBBY.getByName('official')
      for (;;) {
        const [head] = kv.list<Update>({ prefix: 'out:', limit: 1 })
        if (!head) break
        await lobby.applyUpdate(head[1])
        kv.delete(head[0])
      }
    } catch {
      await this.ctx.storage.setAlarm(Date.now() + 5000)
    } finally {
      this.sending = false
    }
  }

  async alarm() {
    await this.flush()
    if ([...this.ctx.storage.kv.list({ prefix: 'out:', limit: 1 })].length) {
      await this.ctx.storage.setAlarm(Date.now() + 10000)
    }
  }
}
