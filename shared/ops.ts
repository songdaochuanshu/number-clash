import type { RoomSummary, Draw } from './game'
export interface Ops {
  rooms: (RoomSummary & { online: number })[]
  online: number
  visits: { day: string; total: number }[]
  people: {
    alias: string
    name: string | null
    city: string | null
    network: string | null
    seen: number
    blocked: number
    errors: number
    coins: number
    online: boolean
  }[]
  games: {
    id: number
    round: number
    time: number
    draw: Draw | null
    scores: { name: string; number: number; coins: number }[]
  }[]
  audit: { alias: string; time: number; blocked: number }[]
}
