import { validName, validSize } from '../shared/game'
import type { Env } from './model'
export { Lobby } from './lobby'
export { Room } from './room'

const encoder = new TextEncoder()
function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } })
}
const fail = (error: string, status = 400) => json({ error }, status)

async function fingerprint(ip: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(ip))
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
}

async function body(req: Request) {
  if (!req.body || !req.headers.get('content-type')?.startsWith('application/json')) return null
  const reader = req.body.getReader()
  let used = 0
  const data = new Uint8Array(1024)
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (used + value.length > data.length) {
      await reader.cancel()
      return null
    }
    data.set(value, used)
    used += value.length
  }
  try {
    return JSON.parse(new TextDecoder().decode(data.subarray(0, used)))
  } catch {
    return null
  }
}

function authorized(req: Request, token: string) {
  if (!token) return false
  const got = encoder.encode(req.headers.get('authorization') ?? '')
  const expected = encoder.encode('Bearer ' + token)
  return got.length === expected.length && crypto.subtle.timingSafeEqual(got, expected)
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url)
    const { pathname: path } = url
    const origin = req.headers.get('origin')
    if (origin && origin !== url.origin) return fail('来源无效', 403)
    const get = req.method === 'GET'
    const post = req.method === 'POST'
    const socket = get && req.headers.get('upgrade')?.toLowerCase() === 'websocket'
    const lobby = env.LOBBY.getByName('official')
    if (path === '/api/admin') {
      if (!authorized(req, env.ADMIN_TOKEN)) return fail('口令无效或后台未启用', 401)
      if (get)
        return json(
          url.searchParams.has('ops')
            ? await lobby.dashboard(Math.max(0, Number(url.searchParams.get('page')) | 0))
            : await lobby.rooms(),
        )
      if (!post) return fail('请求方式无效', 405)
      const data = await body(req)
      if (['ban', 'allow'].includes(data?.action) && typeof data.alias === 'string')
        return (await lobby.moderate(data.alias, data.action === 'ban'))
          ? json({ ok: true })
          : fail('玩家不存在或状态已变更', 409)
      if (data?.action === 'create' && validSize(data.size))
        return json(await lobby.create(data.size), 201)
      if (
        !Number.isSafeInteger(data?.id) ||
        !(data.action === 'close' || (data.action === 'resize' && validSize(data.size)))
      )
        return fail('无效操作，人数范围为 2–100')
      const seed = await lobby.getRoom(data.id)
      if (!seed) return fail('房间已关闭', 404)
      const room = env.ROOMS.getByName(String(seed.id))
      const result = await room.configure(seed, data.action === 'close' ? null : data.size)
      return result ? json(result) : fail('房间已关闭', 409)
    }

    const secure = url.protocol === 'https:'
    const cookie = secure ? '__Host-clash' : 'clash'
    const value = req.headers
      .get('cookie')
      ?.split(/;\s*/)
      .find((s) => s.startsWith(cookie + '='))
      ?.slice(cookie.length + 1)
    const player = value && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value) ? value : null
    if (path === '/api/session' && get) {
      if (!env.IP_HASH_KEY) return fail('服务尚未配置', 503)
      return json({ ok: true }, 200, {
        'Set-Cookie':
          cookie +
          '=' +
          (player ?? crypto.randomUUID()) +
          '; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000' +
          (secure ? '; Secure' : ''),
      })
    }
    if (!player) return fail('请刷新页面恢复身份', 401)
    if (!env.IP_HASH_KEY) return fail('服务尚未配置', 503)
    const ip = req.headers.get('CF-Connecting-IP')
    // Run optional writes only after the authoritative operation. A failed
    // analytics RPC must never poison the stub used for authorization.
    async function track(network: string | null, error?: string | null, name?: string) {
      try {
        const stats = env.LOBBY.getByName('official')
        const city = req.cf?.city
        await stats.visit(
          player!,
          network,
          typeof city === 'string' ? city.trim().slice(0, 64) || null : null,
        )
        if (name && (!error || error.includes('已锁定') || error.includes('同一 IP')))
          await stats.record(player!, name, !!error)
      } catch {
        console.warn('Lobby statistics unavailable')
      }
    }
    if (path === '/api/lobby' && socket) {
      const response = await lobby.fetch('https://internal/socket', {
        headers: { upgrade: 'websocket', player },
      })
      if (response.status === 101)
        ctx.waitUntil(
          (async () => {
            const network = ip ? await fingerprint(ip, env.IP_HASH_KEY).catch(() => null) : null
            await track(network?.slice(0, 12) ?? null)
          })(),
        )
      return response
    }
    if (!ip) return fail('无法校验网络身份', 503)
    const ipHash = await fingerprint(ip, env.IP_HASH_KEY)
    const match = path.match(/^\/api\/rooms\/([1-9]\d{0,8})$/)
    if (!match || !(post || socket)) return fail('无效请求', 404)
    const seed = await lobby.getRoom(Number(match[1]))
    if (!seed) return fail('房间已关闭', 410)
    const room = env.ROOMS.getByName(String(seed.id))
    if (socket) {
      return room.fetch('https://internal/socket', {
        headers: {
          upgrade: 'websocket',
          identity: JSON.stringify({ player, ipHash }),
          seed: JSON.stringify(seed),
        },
      })
    }
    const data = await body(req)
    if (!validName(data?.name) || !Number.isInteger(data.round)) return fail('请输入 1–12 个字符的昵称')
    if (await lobby.blocked(player)) return fail('此会话已被限制选数', 403)
    const error = await room.pick(seed, data.round, {
      player,
      ipHash,
      name: data.name.trim(),
      number: data.number,
    })
    ctx.waitUntil(track(ipHash.slice(0, 12), error, data.name.trim()))
    return error ? fail(error, 409) : json({ ok: true })
  },
} satisfies ExportedHandler<Env>
