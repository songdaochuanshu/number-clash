import { Share2 } from 'lucide-react'
import { useState } from 'react'
export function Share({ id, result }: { id: number; result?: string }) {
  const [status, setStatus] = useState('')
  const url = location.origin + '/?room=' + id
  const text = '撞号 · ' + id + ' 号房 ' + (result ?? '等你来挑战！')
  const copy = result ? text + ' ' + url : url
  async function share() {
    setStatus('')
    if (navigator.share) {
      try {
        await navigator.share({ title: '撞号', text, url })
        return
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(copy)
      setStatus('已复制，去发给好友吧')
    } catch {
      setStatus('长按复制')
    }
  }
  return (
    <div style={{ textAlign: 'center' }}>
      <button style={{ minHeight: 44, color: 'var(--accent)' }} onClick={share}>
        <Share2 size={18} />
        {result ? '分享战绩' : '邀请好友'}
      </button>
      {status && (
        <div role="status">
          {status}
          {status === '长按复制' && (
            <input
              style={{ background: 'var(--ink)', padding: 10, width: '95%' }}
              readOnly
              value={copy}
              onFocus={(e) => e.target.select()}
            />
          )}
        </div>
      )}
    </div>
  )
}
