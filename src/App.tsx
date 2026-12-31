import { useState } from 'react'
import {
  CircleHelp,
  Trophy,
  Volume2,
  VolumeX,
  Pencil,
  LockKeyhole,
  MousePointerClick,
  UsersRound,
} from 'lucide-react'
import { Board, Rooms } from './components/Board'
import { NameForm, Ranking, Rules } from './components/Panels'
import { Dialog } from './components/Dialog'
import { Result } from './components/Result'
import { drawKey, useGame } from './useGame'
import { play, toggleSound } from './sound'
import coin from './art/coin.svg'
import title from './art/title.svg'
import './styles/board.css'
import './styles/results.css'

type Panel = '排行榜' | '游戏玩法' | '修改昵称' | '起个昵称'
export default function App() {
  const game = useGame()
  const { live, room, joined, pending } = game
  const [sound, setSound] = useState(localStorage.getItem('sound') !== 'off')
  const [name, setName] = useState(localStorage.getItem('nickname') ?? '')
  const [panel, open] = useState<Panel | null>(null)
  const [target, setTarget] = useState<{ key: string; n: number }>()
  function close() {
    open(null)
    setTarget(undefined)
  }
  function save(value: string) {
    setName(value)
    localStorage.setItem('nickname', value)
    if (target) void game.pick(target.n, value, target.key)
    else play('tap')
    close()
  }
  function pick(n: number) {
    if (!live) return
    if (name) void game.pick(n, name, drawKey(live))
    else {
      play('tap')
      setTarget({ key: drawKey(live), n })
      open('起个昵称')
    }
  }
  return (
    <main>
      <div className="stage" aria-hidden="true" />
      <header>
        <div className="balance">
          <img src={coin} alt="金币" />
          {game.coins.toLocaleString()}
        </div>
        {name && (
          <button className="profile" onClick={() => open('修改昵称')}>
            <span>{name}</span>
            <Pencil size={15} />
          </button>
        )}
        <div className="tools">
          <button className="iconBtn" onClick={() => open('排行榜')} aria-label="排行榜">
            <Trophy className="trophy" />
            <span>排行榜</span>
          </button>
          <button className="iconBtn" onClick={() => open('游戏玩法')} aria-label="游戏玩法">
            <CircleHelp />
            <span>玩法</span>
          </button>
          <button
            className="iconBtn"
            onClick={() => setSound(toggleSound())}
            aria-label={sound ? '关闭音效' : '开启音效'}
          >
            {sound ? <Volume2 /> : <VolumeX />}
          </button>
        </div>
      </header>
      <div className="hero">
        <h1>
          <img src={title} alt="撞号" />
        </h1>
        <div className="tagline">
          选几赢<span>几万</span>，撞号就归零！
        </div>
      </div>
      <section className="cabinet" aria-label="游戏区">
        {room ? (
          <>
            <Rooms rooms={game.rooms} active={room.id} select={game.choose} />
            <div className="console">
              <Board
                state={live ?? room}
                live={live}
                ready={joined && !!live}
                pending={pending}
                pick={pick}
                history={game.history}
              />
              <div className="controls">
                {live?.mine || pending ? (
                  <div className="locked">
                    <LockKeyhole />
                    <div>
                      <strong>
                        {live?.mine ? '已锁定 ' + live.mine + ' 号' : '正在锁定 ' + pending + ' 号…'}
                      </strong>
                      <small>离开房间也能参与开奖</small>
                    </div>
                    <span>还差 {live!.size - live!.count} 人</span>
                  </div>
                ) : live?.ipUsed ? (
                  <p className="hint">
                    <LockKeyhole />
                    同一 IP 本局已选，请等待开奖
                  </p>
                ) : name ? (
                  <p className="hint">
                    <MousePointerClick />
                    点击数字直接锁定，独占 <b>{room.size} 号</b> 赢 <b>{room.size} 万</b>
                  </p>
                ) : (
                  <NameForm action="开始游戏" save={save} />
                )}
              </div>
            </div>
            <div className="foot">
              <UsersRound size={17} />
              全真人对局
              <i />满 {room.size} 人自动开奖
              <i />
              选数即锁定
            </div>
          </>
        ) : (
          <div className="console placeholder">
            {!game.connected ? '正在连接游戏大厅…' : '暂无开放房间'}
          </div>
        )}
      </section>
      {panel && (
        <Dialog title={panel === '排行榜' ? '累计金币排行榜' : panel} close={close}>
          {panel === '排行榜' ? (
            <Ranking leaders={game.lobby?.leaders ?? []} />
          ) : panel === '游戏玩法' ? (
            <Rules />
          ) : (
            <>
              <NameForm
                action={target ? '锁定 ' + target.n + ' 号' : '保存'}
                initial={name}
                save={save}
              />
              {target && <small>确认后无法改选</small>}
            </>
          )}
        </Dialog>
      )}
      {game.current && (
        <Result entry={game.current} key={drawKey(game.current.draw)} close={game.dismiss} />
      )}
      {game.closed && (
        <Dialog title="房间已关闭" close={() => game.setClosed('')}>
          <p>{game.closed}</p>
          <button className="primary" onClick={() => game.setClosed('')}>
            知道了
          </button>
        </Dialog>
      )}
      {game.toast && (
        <div className="toast" role="status">
          {game.toast}
        </div>
      )}
    </main>
  )
}
