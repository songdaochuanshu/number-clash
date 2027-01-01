import type { Ops } from '../shared/ops'
const stamp = (t: number) => new Date(t).toLocaleString('zh-CN')
export function Operations({
  data,
  page,
  navigate,
  change,
}: {
  page: number
  navigate?: (page: number) => void
  data: Ops
  change: (alias: string, blocked: boolean) => void
}) {
  const { people, visits, games, audit } = data
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10)
    return { day, total: visits.find((v) => v.day === day)?.total }
  })
  const max = Math.max(1, ...visits.map((v) => v.total))
  return (
    <>
      <div className="metrics">
        {[
          ['大厅在线', data.online],
          ['开放房间', data.rooms.length],
          ['本轮已选', data.rooms.reduce((n, r) => n + r.count, 0)],
        ].map(([label, n]) => (
          <div key={label}>
            {label}
            <strong>{n}</strong>
          </div>
        ))}
      </div>
      <article>
        <h2>
          访问趋势 <small>UTC · 每日去重会话</small>
        </h2>
        <div className="chart">
          {days.map((d) => (
            <div key={d.day}>
              {d.total ?? '—'}
              <i style={{ height: 2 + (56 * (d.total ?? 0)) / max }} />
              {d.day.slice(5)}
            </div>
          ))}
        </div>
        <small>每 5 秒刷新 · — 表示无记录 · 历史数据未补录</small>
      </article>
      <details>
        <summary>玩家与异常 · {people.length} 人</summary>
        <p>每页最多 100 个会话，封禁优先。重复选数含同网络冲突，仅供核查。封禁只限制此会话后续选数。</p>
        <button disabled={!navigate || !page} onClick={() => navigate?.(page - 1)}>
          上一页
        </button>{' '}
        第 {page + 1} 页{' '}
        <button disabled={!navigate || people.length < 100} onClick={() => navigate?.(page + 1)}>
          下一页
        </button>
        {people.map((p) => (
          <div className="person" key={p.alias}>
            <button className={p.blocked ? '' : 'danger'} onClick={() => change(p.alias, !p.blocked)}>
              {p.blocked ? '解封' : '封禁'}
            </button>
            {p.online ? '🟢 ' : '○ '}
            {p.name ?? '未知'} · {p.coins} 金币
            <br />
            <small>
              #{p.alias.slice(0, 8)} · {p.city ?? '未知'} · 网络 {p.network ?? '未知'}
              <br />
              {stamp(p.seen)}
            </small>
            {!!p.errors && <b className="danger"> 重复选数 ×{p.errors}</b>}
          </div>
        ))}
      </details>
      <details>
        <summary>封禁日志 · 最近 100 条</summary>
        {audit.map((a, i) => (
          <p key={i}>
            {stamp(a.time)} · {a.blocked ? '封禁' : '解封'} #{a.alias.slice(0, 8)}
          </p>
        ))}
      </details>
      <details>
        <summary>历史对局 · 最近 50 场</summary>
        {games.map((g) => (
          <details key={g.id + '-' + g.round}>
            <summary>
              {g.id} 房 / 第 {g.round} 局 · {g.draw ? '已结算' : '取消'} · {stamp(g.time)}
            </summary>
            {g.draw && (
              <>
                <p>号码 × 人数</p>
                {g.draw.counts.map((n, i) => (
                  <span className="freq" key={i}>
                    {i + 1} × {n}
                  </span>
                ))}
                {g.scores.map((s, i) => (
                  <p key={i}>
                    {s.name} · {s.number} 号 · +{s.coins} 金币
                  </p>
                ))}
              </>
            )}
          </details>
        ))}
      </details>
      <h2>房间管理</h2>
    </>
  )
}
