import { useState, type FormEvent } from 'react'
import { request } from './network'
import type { RoomSummary } from '../shared/game'
import './styles/admin.css'

export default function Admin() {
  const [token, setToken] = useState('')
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null)
  const [message, show] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(data?: { action: 'create' | 'close' | 'resize'; id?: number; size?: number }) {
    show('')
    setBusy(true)
    try {
      if (!data) setRooms(await request('admin', undefined, token))
      else {
        const room = await request<RoomSummary>('admin', data, token)
        setRooms((old) =>
          [...(old ?? []).filter((r) => r.id !== room.id), ...(room.closed ? [] : [room])].sort(
            (a, b) => a.id - b.id,
          ),
        )
        show(
          room.id +
            ' 号房' +
            (room.closed
              ? '已关闭'
              : data.action === 'create'
                ? '已创建'
                : room.nextSize
                  ? '将在下一局调整人数'
                  : '将沿用本局人数'),
        )
      }
    } catch (e) {
      show(e instanceof Error ? e.message : '请求失败')
    } finally {
      setBusy(false)
    }
  }
  function submit(e: FormEvent<HTMLFormElement>, id?: number) {
    e.preventDefault()
    const size = Number(new FormData(e.currentTarget).get('size'))
    void run({ action: id ? 'resize' : 'create', id, size })
  }
  return (
    <main className="admin">
      <h1>撞号 · 房间管理</h1>
      <a href="/">回到游戏</a>
      <p role="status">{message}</p>
      {!rooms ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run()
          }}
        >
          <label>
            管理口令
            <input
              type="password"
              autoComplete="current-password"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy}>
            进入后台
          </button>
        </form>
      ) : (
        <>
          <button disabled={busy} onClick={() => run()}>
            刷新人数
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setToken('')
              setRooms(null)
              show('')
            }}
          >
            退出后台
          </button>
          <form onSubmit={(e) => submit(e)}>
            <label>
              新房人数
              <input type="number" name="size" min="2" max="100" defaultValue="20" required />
            </label>
            <button className="primary" disabled={busy}>
              新建房间
            </button>
          </form>
          {rooms.map((r) => (
            <section key={r.id}>
              <h2>{r.id} 号房</h2>
              <p>
                第 {r.round} 局 · 已选 {r.count} / {r.size} 人
                {r.nextSize && ' · 下一局 ' + r.nextSize + ' 人'}
              </p>
              <form onSubmit={(e) => submit(e, r.id)}>
                <label>
                  下局人数
                  <input
                    key={r.nextSize ?? r.size}
                    name="size"
                    type="number"
                    min="2"
                    max="100"
                    required
                    defaultValue={r.nextSize ?? r.size}
                  />
                </label>
                <button disabled={busy}>保存</button>
                <button
                  type="button"
                  className="danger"
                  disabled={busy}
                  onClick={() => {
                    if (confirm('关闭 ' + r.id + ' 号房？本局将取消，已选玩家会收到通知。'))
                      void run({ action: 'close', id: r.id })
                  }}
                >
                  关闭房间
                </button>
              </form>
            </section>
          ))}
        </>
      )}
    </main>
  )
}
