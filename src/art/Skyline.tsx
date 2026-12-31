import { useLayoutEffect, useRef } from 'react'

// Paint once at a low native resolution. Integer coordinates keep distant
// lights and the chain-link fence on the same pixel grid on narrow screens.
function paint(canvas: HTMLCanvasElement) {
  const compact = canvas.clientWidth <= 680
  const scale = compact ? 2 : Math.max(2, Math.round(canvas.clientHeight / 310))
  const width = (canvas.width = Math.round(canvas.clientWidth / scale))
  const height = (canvas.height = Math.round(canvas.clientHeight / scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  // Frame the skyline below the keypad on mobile, alongside it on desktop.
  const horizon = compact ? Math.max(height - 32, 1) : Math.round(height * 0.62)
  const floor = compact ? height + 40 : Math.round(height * 0.88)
  let seed = 612
  function random(n: number) {
    seed = (seed * 16807) % 2147483647
    return Math.floor((seed / 2147483647) * n)
  }
  const box = (color: string, x: number, y: number, w = 1, h = 1) => {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }

  const sky = ctx.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, '#09132c')
  sky.addColorStop(0.48, '#193867')
  sky.addColorStop(0.78, '#416e99')
  sky.addColorStop(0.92, '#ae869d')
  sky.addColorStop(1, '#ffae87')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)

  for (let i = 0; i < (width * horizon) / 510; i++) {
    const x = random(width),
      y = random(horizon * 0.78)
    const nearTitle = Math.abs(x - width / 2) < Math.min(width * 0.46, 210 / scale)
    const inHeader = y * scale < 66 && (!compact || x < width * 0.24 || x > width * 0.6)
    if (inHeader || (nearTitle && y < height * 0.32 && y * scale > 60)) continue
    box(['#667fa9', '#98b6cf', '#45638e', '#405989'][random(4)], x, y)
    if (random(17) === 0) {
      box('#80bfce', x - 1, y, 3)
      box('#80bfce', x, y - 1, 1, 3)
      box('#eefff4', x, y)
    }
  }
  const moonX = Math.round(width * (compact ? 0.083 : 0.155)),
    moonY = Math.round(height * (compact ? 0.23 : 0.19))
  const radius = compact ? 7 : 12
  for (let y = -radius; y <= radius; y++)
    for (let x = -radius; x <= radius; x++) {
      if (Math.hypot(x, y) <= radius && Math.hypot(x - 5, y + 5) > radius - 1) {
        box(x + y > radius - 3 ? '#a4c9de' : '#fff4c8', moonX + x, moonY + y)
      }
    }

  // Long, stepped banks of clouds with warm edges at the horizon.
  function cloud(x: number, y: number, length: number, body: string, edge: string) {
    for (let i = 0; i < length; i += 2) {
      const taper = Math.sin((i / length) * Math.PI)
      const depth = Math.floor(
        (taper * (0.8 + 0.22 * Math.sin(i / 6) + 0.16 * Math.cos(i / 3)) * length) / 8,
      )
      box(body, x + i, y - depth, 2, depth)
      if (depth > 1) box(edge, x + i, y - depth, 2, 1)
    }
    for (let i = 0; i < 10; i++) {
      box(body, x + random(length) - 11, y + random(5) - 2, random(length / 3) + 2)
    }
  }
  cloud(-18, height * 0.34, 66, '#244275', '#314e7f')
  cloud(width * 0.18, height * 0.415, 60, '#305687', '#476794')
  cloud(width - 100, height * 0.285, 120, '#1f3969', '#2f4d7c')
  cloud(width - 140, height * 0.355, 80, '#294878', '#365485')
  for (let i = 0; i < width; i += 60 + random(35)) {
    cloud(i - 12, horizon - 19 - random(12), 50 + random(72), '#556c96', '#9f88a0')
    cloud(i, horizon - 6 - random(10), 40 + random(52), '#706f93', '#df9292')
  }

  function tower(x: number, y: number, w: number, front: string, side: string, lit: string) {
    const split = Math.round(w * 0.66)
    box(side, x, y, w, floor - y)
    box(front, x, y, split, floor - y)
    box(side, x + 2, y - 3, Math.max(2, w - 7), 3)
    if (random(2)) box(side, x + 4, y - 9, 1, 9)
    const bar = random(3) === 0
    for (let row = y + 3; row < floor - 3; row += 4) {
      if (bar) box(side, x + 1, row, w - 2)
      for (let col = x + 2; col < x + w - 2; col += 3) {
        if (random(12) > 5 || col === x + split) continue
        box(random(5) === 0 ? '#f4ad85' : lit, col, row, bar ? 2 : 1, bar ? 1 : 2)
      }
    }
  }
  for (let x = 0; x < width;) {
    const w = 5 + random(10)
    box('#485781', x, horizon - random(16), w, floor - horizon + 16)
    x += w
  }
  for (let x = -6; x < width;) {
    const w = 10 + random(12)
    tower(x, horizon + random(28) - 27, w, '#293d67', '#334d77', '#6e91ae')
    x += w + random(4)
  }
  const spire = Math.round(width * 0.872)
  const roof = horizon - 54
  box('#152744', spire + 8, roof - 24, 1, 25)
  box('#ff7770', spire + 8, roof - 24, 1, 2)
  box('#223657', spire + 5, roof - 9, 8, 12)
  tower(spire, roof, 18, '#142746', '#1b3358', '#65adbf')
  box('#659eb3', spire + 1, roof + 1, 16)
  box('#4d7995', spire + 15, roof + 3, 1, 43)
  for (let x = -14; x < width;) {
    const w = 16 + random(21)
    tower(x, horizon + random(40) - 7, w, '#142543', '#1a2e51', '#487596')
    x += w + random(7)
  }

  if (compact) return

  // A foreground rooftop, power lines and a fenced practice court.
  const ink = '#091429'
  function pole(x: number, y: number) {
    box(ink, x, y, 3, floor - y)
    for (const dy of [4, 10]) {
      box(ink, x - 8, y + dy, 20, 2)
      for (const dx of [-6, -3, 5, 8]) box(ink, x + dx, y + dy - 2, 2, 2)
    }
    box('#223352', x + 1, y + 12, 1, floor - y - 12)
    box(ink, x - 3, y + 17, 4, 9)
  }
  const postX = Math.floor(width * 0.072)
  const postY = horizon - 44
  const farX = Math.floor(width * 0.44)
  pole(postX, postY)
  for (const [dx, dy, sag] of [
    [-6, 3, 15],
    [8, 3, 19],
    [5, 9, 23],
    [-3, 10, 12],
  ]) {
    for (let x = 0; x < farX; x++) {
      const t = (x - postX - dx) / (farX - postX)
      box(ink, x, postY + dy + (t < 0 ? -t * 51 : t * 46 + t * (1 - t) * sag * 4))
    }
  }
  const rail = floor - 33
  for (let y = rail; y < floor; y++) {
    for (let x = 0; x < width; x++) {
      if ((x + y) % 8 === 0 || (x - y) % 8 === 0) box('#10213bcc', x, y)
    }
  }
  for (let x = 7; x < width; x += 40) {
    box(ink, x, rail - 3, 3, 36)
    box('#3c5472', x, rail - 3, 2, 1)
  }
  box(ink, 0, rail, width, 2)
  box('#344461', 0, rail, width)
  box(ink, 0, floor - 5, width, 6)
  box('#283f5f', 0, floor - 5, width, 1)
  box('#111f38', 0, floor, width, height - floor)
  for (let x = 0; x < width; x += 49) {
    for (let y = floor; y <= height; y++)
      box('#0b182f', x + ((x - width / 2) * (y - floor)) / 170, y, 2)
  }
  for (let y = floor + 5; y < height; y += 10) box('#0e1b32', 0, y, width)
  box('#263956', 0, floor + 13, width, 2)
  for (let i = 0; i < width / 6; i++)
    box('#1c3050', random(width), floor + 2 + random(height - floor), random(7) + 1)
}

export function Skyline() {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const stage = ref.current!
    const resize = new ResizeObserver(() => paint(stage))
    resize.observe(stage)
    return () => resize.disconnect()
  }, [])
  return <canvas ref={ref} aria-hidden="true" className="stage" />
}
