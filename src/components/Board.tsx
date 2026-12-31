import { useEffect, useRef } from 'react'
import { History, LockKeyhole, UsersRound, Radio, ChevronLeft, ChevronRight } from 'lucide-react'
import type { RoomSummary, RoomView } from '../../shared/game'

export function Rooms({
  rooms,
  active,
  select,
}: {
  rooms: RoomSummary[]
  active: number
  select: (id: number) => void
}) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el && el.parentElement)
      el.parentElement.scrollLeft = el.offsetLeft - (el.parentElement.clientWidth - el.offsetWidth) / 2
  }, [active])
  const index = rooms.findIndex((r) => r.id === active)
  return (
    <div className={'selector ' + (rooms.length > 3 ? 'more' : '')}>
      {rooms.length > 3 && (
        <button aria-label="上一个房间" disabled={!index} onClick={() => select(rooms[index - 1].id)}>
          <ChevronLeft />
        </button>
      )}
      <nav aria-label="官方房间" className="rooms">
        {rooms.map((r) => (
          <button
            key={r.id}
            aria-pressed={r.id === active}
            ref={r.id === active ? ref : null}
            onClick={() => select(r.id)}
          >
            <strong>{r.id} 号房</strong>
            <span>
              <UsersRound size={16} strokeWidth={2.6} />
              {r.count} / {r.size}
            </span>
          </button>
        ))}
      </nav>
      {rooms.length > 3 && (
        <button
          aria-label="下一个房间"
          disabled={index === rooms.length - 1}
          onClick={() => select(rooms[index + 1].id)}
        >
          <ChevronRight />
        </button>
      )}
    </div>
  )
}

interface BoardProps {
  state: RoomSummary
  live?: RoomView
  ready: boolean
  pending: number | null
  pick: (n: number) => void
  history: () => void
}

export function Board({ state, live, ready, pending, pick, history }: BoardProps) {
  const { round, size } = state
  const locked = !!(pending || live?.mine || live?.ipUsed)
  return (
    <>
      <div className="boardHead">
        <span className="round">第 {String(round).padStart(3, '0')} 局</span>
        <span className={'status ' + (ready ? '' : 'offline')}>
          <Radio size={17} />
          {!ready ? '连接中' : locked ? '等待开奖' : '选数中'}
        </span>
        <button onClick={history}>
          <History size={16} />
          上局结果
        </button>
      </div>
      <div className={'grid ' + (size > 25 ? 'dense' : '')} aria-label="选数棋盘">
        {Array.from({ length: size }, (_, i) => i + 1).map((n) => (
          <button
            type="button"
            key={n}
            disabled={!ready || locked}
            className={'tile ' + (live?.mine === n || pending === n ? 'chosen' : '')}
            aria-label={'选择 ' + n + ' 号'}
            onClick={() => pick(n)}
          >
            {n}
            {live?.mine === n && <LockKeyhole />}
          </button>
        ))}
      </div>
    </>
  )
}
