import type { Draw, RoomSummary, RoomView } from '../shared/game'
import type { Room } from './room'
import type { Lobby } from './lobby'

export interface Env {
  LOBBY: DurableObjectNamespace<Lobby>
  ROOMS: DurableObjectNamespace<Room>
  ADMIN_TOKEN: string
  IP_HASH_KEY: string
}

export interface Identity {
  player: string
  ipHash: string
}
export interface Pick extends Identity {
  name: string
  number: number
}
export interface Round extends RoomSummary {
  revision: number
  picks: Pick[]
  last: Draw | null
}
export interface Update {
  room: RoomSummary
  revision: number
  end?: { draw: Draw | null; entries: Omit<Pick, 'ipHash'>[] }
}

export const initial = (id: number, size: number): RoomSummary => ({
  id,
  size,
  count: 0,
  round: 1,
  nextSize: null,
  closed: false,
})

export function summary({ id, size, count, round, nextSize, closed }: Round): RoomSummary {
  return { id, size, count, round, nextSize, closed }
}

// Build a fresh, explicitly public view. Never send the live histogram or other picks.
export function view(s: Round, who: Identity): RoomView {
  return {
    ...summary(s),
    last: s.last,
    mine: s.picks.find((p) => p.player === who.player)?.number ?? null,
    ipUsed: s.picks.some((p) => p.ipHash === who.ipHash),
  }
}

export function finish(s: Round): Update['end'] {
  const entries = s.picks.map(({ player, name, number }) => ({ player, name, number }))
  s.picks = []
  s.count = 0
  if (s.closed) return { draw: null, entries }
  const counts: number[] = Array(s.size).fill(0)
  for (const p of entries) counts[p.number - 1]++
  s.last = { id: s.id, round: s.round, size: s.size, counts }
  s.round++
  s.size = s.nextSize ?? s.size
  s.nextSize = null
  return { draw: s.last, entries }
}
