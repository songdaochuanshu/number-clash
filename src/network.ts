import { useEffect, useRef, useState } from 'react'

export async function request<T>(path: string, data?: unknown, token?: string): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(data),
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) throw new Error(result?.error || '连接中断，请重试')
  return result
}

// A single session bootstrap precedes both subscriptions. Every connection gets
// a complete snapshot, including the private pick, before controls are enabled.
export function useStream<T>(path: string | null, receive: (message: T) => void) {
  const current = useRef(receive)
  current.current = receive
  const [connected, setConnected] = useState('')
  useEffect(() => {
    if (!path) return
    let stopped = false
    let retries = 0
    let socket: WebSocket | null = null
    let timer: number
    let lastContact = 0
    function retry() {
      if (stopped) return
      setConnected('')
      window.clearTimeout(timer)
      timer = window.setTimeout(connect, Math.min(8000, 450 * 2 ** retries++) + Math.random() * 250)
    }
    async function connect() {
      if (stopped || socket) return
      try {
        if (path === 'lobby') await request('session')
        if (stopped) return
        const ws = new WebSocket(
          (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/' + path,
        )
        socket = ws
        lastContact = Date.now()
        ws.onmessage = ({ data }) => {
          if (stopped || socket !== ws) return
          lastContact = Date.now()
          if (data === 'pong') return
          current.current(JSON.parse(data))
          retries = 0
          setConnected(path!)
        }
        ws.onclose = () => {
          if (socket === ws) {
            socket = null
            retry()
          }
        }
        ws.onerror = () => ws.close()
      } catch {
        retry()
      }
    }
    function check() {
      if (socket && Date.now() - lastContact > 30000) {
        socket.close()
        socket = null
        retry()
      } else if (socket?.readyState === WebSocket.OPEN) socket.send('ping')
    }
    void connect()
    const interval = window.setInterval(check, 12000)
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      stopped = true
      setConnected('')
      socket?.close()
      window.clearTimeout(timer)
      window.clearInterval(interval)
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [path])
  return !!path && path === connected
}
