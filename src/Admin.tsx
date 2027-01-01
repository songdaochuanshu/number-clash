import { Operations } from './Operations'
import type { Ops } from '../shared/ops'
import { useEffect } from 'react'
import { useState, type FormEvent } from 'react'
import { request } from './network'
import type { RoomSummary } from '../shared/game'
import './styles/admin.css'

export default function Admin() {
  const [token, setToken] = useState('')
  const [ops, setOps] = useState<Ops | RoomSummary[]>()
  const [page, setPage] = useState(0)
  const rooms = Array.isArray(ops) ? ops : ops?.rooms
  const [message, show] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!ops || busy) return
    let stale = false
    const timer = setTimeout(
      () =>
        request<Ops>('admin?ops&page=' + page, undefined, token)
          .then((value) => {
            if (!stale) setOps(value)
          })
          .catch(() => {
            if (!stale) {
              setOps(undefined)
              show('刷新失败，请重新登录')
            }
          }),
      5000,
    )
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [ops, busy, token, page])
  async function run(data?: { action: string; id?: number; size?: number; alias?: string }) {
    show('')
    setBusy(true)
    try {
      if (data) {
        const room = await request<RoomSummary>('admin', data, token)
        if (data.alias) show('会话权限已更新')
        else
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
      setOps(await request<Ops>('admin?ops&page=' + page, undefined, token))
    } catch (e) {
      show(e instanceof Error ? e.message : '请求失败')
    } finally {
      setBusy(false)
    }
  }
  async function navigate(next: number) {
    setBusy(true)
    try {
      setOps(await request<Ops>('admin?ops&page=' + next, undefined, token))
      setPage(next)
    } catch {
      show('读取失败')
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
      <h1>撞号 · 运营中心</h1>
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
              setOps(undefined)
              show('')
            }}
          >
            退出后台
          </button>
          {Array.isArray(ops) ? (
            <p>服务升级中，仅开放房间管理</p>
          ) : (
            <Operations
              page={page}
              navigate={busy ? undefined : navigate}
              data={ops!}
              change={(alias, blocked) => {
                if (!busy && confirm((blocked ? '封禁' : '解封') + '会话 #' + alias.slice(0, 8) + '？'))
                  void run({ action: blocked ? 'ban' : 'allow', alias })
              }}
            />
          )}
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
              <h2>
                {r.id} 号房 {'online' in r ? ' · ' + r.online + ' 在线' : ''}
              </h2>
              <p>
                {r.count ? '选数中' : '等待加入'} · 第 {r.round} 局 · 已选 {r.count} / {r.size} 人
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
