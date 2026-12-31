import { useState } from 'react'
import { ChevronsRight, Trophy, UserRound } from 'lucide-react'
import coin from '../art/coin.svg'
import { validName, type Score } from '../../shared/game'

export function NameForm({
  action,
  initial = '',
  save,
}: {
  action: string
  initial?: string
  save: (name: string) => void
}) {
  const [value, setValue] = useState(initial)
  const [error, setError] = useState(false)
  return (
    <form
      className="nameForm"
      onSubmit={(e) => {
        e.preventDefault()
        if (!validName(value.trim())) return setError(true)
        save(value.trim())
      }}
    >
      <label className={error ? 'invalid' : ''}>
        <UserRound size={21} />
        <input
          value={value}
          maxLength={12}
          autoComplete="nickname"
          onChange={(e) => {
            setError(false)
            setValue(e.target.value)
          }}
          placeholder="输入你的昵称"
          aria-label="昵称"
        />
      </label>
      <button className="primary">
        {action}
        <ChevronsRight strokeWidth={3} />
      </button>
      {error && <small role="alert">请填写 1–12 个字符的昵称</small>}
    </form>
  )
}

export function Ranking({ leaders }: { leaders: Score[] }) {
  return leaders.length ? (
    <ol className="leaders">
      {leaders.map(({ name, coins }, i) => (
        <li key={i}>
          <b>{i + 1}</b>
          <span>{name}</span>
          <img src={coin} alt="金币" />
          {coins.toLocaleString()}
        </li>
      ))}
    </ol>
  ) : (
    <div className="empty">
      <Trophy size={48} />
      <p>还没有人上榜，等你拿下第一名！</p>
    </div>
  )
}

export function Rules() {
  return (
    <ol className="rules">
      <li>
        <b>选一个数</b>每房人数决定数字范围。20 人房可选 1–20，点击即锁定，离开也保留。
      </li>
      <li>
        <b>独占赢金币</b>满员自动开奖。只有你选了 7，就赢 7 万虚拟金币。两人或更多人选 7，大家的 7 都得
        0。
      </li>
      <li>
        <b>再来一局</b>开奖后自动开新局。每个房间每局同一 IP 只能选一次。
      </li>
      <li>
        <b>累计排行</b>金币跟随本浏览器的匿名身份，清除 Cookie 后无法找回。虚拟金币仅用于游戏排名。
      </li>
    </ol>
  )
}
