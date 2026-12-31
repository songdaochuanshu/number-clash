export interface RoomSummary {
  id: number
  round: number
  size: number
  count: number
  nextSize: number | null
  closed: boolean
}

export interface Draw {
  id: number
  round: number
  size: number
  counts: number[]
}

export interface RoomView extends RoomSummary {
  mine: number | null
  ipUsed: boolean
  last: Draw | null
}

export interface Score {
  name: string
  coins: number
}

export type Receipt =
  | { type: 'closed'; id: number; round: number; number: number }
  | { type: 'draw'; id: number; round: number; number: number; draw: Draw }

export type Feed =
  | { type: 'lobby'; rooms: RoomSummary[]; leaders: Score[] }
  | { type: 'wallet'; coins: number; receipts: Receipt[] }

export const validSize = (n: unknown): n is number =>
  Number.isInteger(n) && Number(n) >= 2 && Number(n) <= 100
export const validName = (s: unknown): s is string =>
  typeof s === 'string' && !!s.trim() && [...s].length <= 12 && !/[\p{Cc}\p{Cf}]/u.test(s)

export function reward(draw: Draw, n: number) {
  return draw.counts[n - 1] === 1 ? n * 10000 : 0
}
