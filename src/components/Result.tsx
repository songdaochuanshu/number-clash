import { Share } from './Share'
import { useEffect, useState, type CSSProperties } from 'react'
import { reward } from '../../shared/game'
import { play } from '../sound'
import type { Reveal } from '../useGame'
import coin from '../art/coin.svg'
import { Dialog } from './Dialog'

function Shower() {
  return (
    <div className="shower" aria-hidden="true">
      {Array.from({ length: 26 }, (_, i) => (
        <img
          key={i}
          src={coin}
          alt=""
          style={{
            left: ((i * 39) % 98) + '%',
            animationDelay: (i % 9) * 90 + 'ms',
            animationDuration: 1000 + (i % 5) * 180 + 'ms',
          }}
        />
      ))}
    </div>
  )
}

export function Result({ entry, close }: { entry: Reveal; close: () => void }) {
  const { draw, number, replay } = entry
  const [done, setDone] = useState(!!replay)
  const step = Math.min(60, 2000 / draw.size)
  const amount = number ? reward(draw, number) : 0
  useEffect(() => {
    if (replay) return
    const flipping = window.setInterval(() => play('flip'), 135)
    const finish = window.setTimeout(
      () => {
        window.clearInterval(flipping)
        setDone(true)
        play(number && !amount ? 'clash' : 'win')
      },
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : draw.size * step + 450,
    )
    return () => {
      window.clearInterval(flipping)
      window.clearTimeout(finish)
    }
  }, [draw.size, step, replay, amount, number])
  return (
    <Dialog title={draw.id + ' 号房 · 第 ' + draw.round + ' 局'} close={close} kind="result">
      <div className="legend">
        <span>独占</span>
        <span>撞号</span>
        <span>无人选</span>
      </div>
      <div className={'heat ' + (replay ? 'replay' : '')} aria-label="本局选数热力图">
        {Array.from({ length: 100 }, (_, i) => {
          const count = draw.counts[i]
          return (
            <span
              key={i}
              aria-label={i + 1 + ' 号，' + (count === undefined ? '未开放' : count + ' 人')}
              className={
                (count === undefined
                  ? 'unused'
                  : count > 1
                    ? 'clash'
                    : count === 1
                      ? 'unique'
                      : 'blank') + (number === i + 1 ? ' myPick' : '')
              }
              style={{ '--delay': i * step + 'ms' } as CSSProperties}
            >
              {i + 1}
            </span>
          )
        })}
      </div>
      {draw.size < 100 && <small>本局开放 1–{draw.size} 号</small>}
      <div className="prize" aria-live="polite">
        {!done ? (
          '正在翻牌…'
        ) : number ? (
          <>
            {number} 号{amount ? '独占' : '撞号'}
            <img src={coin} alt="金币" />+{amount.toLocaleString()}
          </>
        ) : (
          draw.counts.filter((c) => c === 1).length + ' 个独占号码'
        )}
      </div>
      {done && number && (
        <Share
          id={draw.id}
          result={'第 ' + draw.round + ' 局，我选了 ' + number + ' 号，获得 ' + amount + ' 金币！'}
        />
      )}
      {done && !replay && <Shower />}
      <button className="primary" onClick={close}>
        {replay ? '回到房间' : done ? '继续游戏' : '跳过动画'}
      </button>
    </Dialog>
  )
}
