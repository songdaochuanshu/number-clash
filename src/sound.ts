type Cue = 'tap' | 'flip' | 'lock' | 'win' | 'clash'
let ctx: AudioContext | undefined
let enabled = localStorage.getItem('sound') !== 'off'

export function toggleSound() {
  enabled = !enabled
  localStorage.setItem('sound', enabled ? 'on' : 'off')
  play('tap')
  return enabled
}

export function play(cue: Cue) {
  if (!enabled || !window.AudioContext) return
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const tones = {
      tap: [620],
      flip: [440],
      lock: [580, 960],
      win: [780, 1280, 1800],
      clash: [235, 110],
    }
    const ac = ctx
    tones[cue].forEach((freq, i) => {
      const voice = ac.createOscillator()
      const volume = ac.createGain()
      const start = ac.currentTime + i * 0.075
      const duration = cue === 'win' ? 0.34 : cue === 'flip' ? 0.04 : 0.12
      voice.type = cue === 'clash' ? 'triangle' : 'sine'
      voice.frequency.setValueAtTime(freq, start)
      voice.frequency.exponentialRampToValueAtTime(
        freq * (cue === 'clash' ? 0.36 : 1.24),
        start + duration,
      )
      volume.gain.setValueAtTime(cue === 'flip' ? 0.03 : 0.09, start)
      volume.gain.exponentialRampToValueAtTime(0.0001, start + duration)
      voice.connect(volume).connect(ac.destination)
      voice.start(start)
      voice.stop(start + duration)
    })
  } catch {
    /* Sound is optional on browsers with restrictive autoplay policies. */
  }
}
