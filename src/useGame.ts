import { useEffect, useRef, useState } from 'react'
import type { Draw, Feed, RoomView } from '../shared/game'
import { request, useStream } from './network'
import { play } from './sound'

export interface Reveal {
  draw: Draw
  number?: number
  replay?: boolean
}
export const drawKey = (d: { id: number; round: number }) => d.id + '-' + d.round

export function useGame() {
  const [lobby, setLobby] = useState<Extract<Feed, { type: 'lobby' }>>()
  const [coins, setCoins] = useState(0)
  const invite = useRef(new URLSearchParams(location.search).get('room'))
  const [roomId, setRoomId] = useState(() =>
    invite.current === null
      ? Number(localStorage.getItem('room')) || 1
      : /^[1-9]\d{0,8}$/.test(invite.current)
        ? Number(invite.current)
        : 0,
  )
  const [view, setView] = useState<RoomView>()
  const [toast, notify] = useState('')
  const [queue, setQueue] = useState<Reveal[]>([])
  const [closed, setClosed] = useState('')
  const [pending, setPending] = useState<{ key: string; number: number }>()
  const [sync, setSync] = useState(0)
  const busy = useRef(false)
  const results = useRef(new Map<number, Reveal>())
  const rooms = lobby?.rooms ?? []
  const room = rooms.find((r) => r.id === roomId) ?? rooms[0]
  const live = view?.id === room?.id && !view?.closed ? view : undefined

  function reveal(entry: Reveal) {
    setQueue((list) => {
      const key = drawKey(entry.draw)
      if (!list.some((r) => drawKey(r.draw) === key)) {
        // Avoid stacking unrelated spectator animations behind an open result.
        if (list.length && !entry.number) return list
        return [...list, entry]
      }
      return list.map((r) =>
        drawKey(r.draw) === key ? { ...entry, number: entry.number ?? r.number } : r,
      )
    })
  }

  const connected = useStream<Feed>('lobby', (msg) => {
    if (msg.type === 'lobby') {
      if (invite.current !== null || lobby?.rooms.some((r) => r.id === roomId)) {
        const target = msg.rooms.find((r) => r.id === roomId && r.count < r.size)
        const next = target ?? msg.rooms.find((r) => r.count < r.size)
        if (!target) notify('房间已关闭、已满或链接无效，已返回大厅')
        if (next) {
          setRoomId(next.id)
          localStorage.setItem('room', String(next.id))
        }
        if (invite.current !== null) {
          invite.current = null
          window.history.replaceState(null, '', '/')
        }
      }
      setLobby(msg)
      return
    }
    setCoins(msg.coins)
    for (const r of msg.receipts) {
      if (r.type === 'draw') results.current.set(r.id, { draw: r.draw, number: r.number })
      const key = 'received-' + r.id
      if (localStorage.getItem(key) === drawKey(r)) continue
      localStorage.setItem(key, drawKey(r))
      if (r.type === 'closed') {
        setClosed(
          (prev) =>
            prev +
            r.id +
            ' 号房已关闭，第 ' +
            r.round +
            ' 局取消。你锁定的 ' +
            r.number +
            ' 号未结算，累计金币不变。',
        )
      } else reveal({ draw: r.draw, number: r.number })
    }
  })
  function history() {
    const draw = live?.last
    if (!draw) return notify('这个房间还没结束过一局')
    const mine = results.current.get(draw.id)
    reveal({ draw, replay: true, number: mine?.draw.round === draw.round ? mine.number : undefined })
  }
  const joined = useStream<RoomView>(
    connected && room ? 'rooms/' + room.id + '?sync=' + sync : null,
    (msg) => {
      if (msg.last && live && msg.round > live.round) reveal({ draw: msg.last })
      setView(msg)
      setPending(undefined)
    },
  )

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => notify(''), 3400)
    return () => window.clearTimeout(id)
  }, [toast])

  function choose(id: number) {
    if (room?.id === id) return
    localStorage.setItem('room', String(id))
    setRoomId(id)
    setView(undefined)
    play('tap')
  }
  async function pick(n: number, name: string, expected: string) {
    if (!joined || !live || drawKey(live) !== expected) {
      notify('房间状态已更新，请重新选数')
      return
    }
    if (busy.current || live.mine || live.ipUsed) return
    busy.current = true
    setPending({ number: n, key: expected })
    play('lock')
    try {
      await request('rooms/' + live.id, { name, number: n, round: live.round })
    } catch (e) {
      notify(e instanceof Error ? e.message : '网络中断，正在确认选数')
      setSync((x) => x + 1)
    } finally {
      busy.current = false
    }
  }
  return {
    lobby,
    coins,
    room,
    rooms,
    live,
    connected,
    joined,
    choose,
    pick,
    toast,
    notify,
    closed,
    setClosed,
    pending: live && pending?.key === drawKey(live) ? pending.number : null,
    history,
    current: queue[0],
    dismiss: () => setQueue((q) => q.slice(1)),
  }
}
