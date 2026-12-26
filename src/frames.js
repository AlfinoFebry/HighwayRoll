// Negotiated on entry so older tabs can race during an update. Each packet is
// self-contained. Missing a packet doesn't break decoding the following one.
export const frameVersion = 1
const fields = [
  's',
  'x',
  'speed',
  'lateral',
  'height',
  'vy',
  'lean',
  'drift',
  'tuck',
  'spin',
  'spinRate',
  'brake',
  'landingTurn',
  'air',
  'ramp',
  'score',
  'combo',
  'chain',
  'event',
  'points',
  'notice',
  'hit',
  'bump',
  'scrape',
  'againstRail',
  'land',
  'wasDown',
  'cooldown',
  'slideTime',
  'clearOf',
]
const rounded = (value) => (typeof value === 'number' ? Math.round(value * 10000) / 10000 : value)

export function packFrame({ tick, remaining, states, lag }) {
  return {
    type: 'pack',
    tick,
    lag,
    remaining,
    states: states.map(({ slot, ack, input, r }) => {
      const buttons = +input.tuck | (+input.brake << 1) | (+input.slide << 2) | (+input.jump << 3)
      // Keep finish times at full precision. The other floats are for short
      // prediction only and have no effect on the server's next step.
      const row = [slot, ack, rounded(input.turn), buttons, r.finish]
      for (const key of fields) row.push(rounded(r[key]))
      return row
    }),
  }
}

export function unpackFrame({ tick, remaining, states, lag }) {
  return {
    type: 'frame',
    tick,
    lag,
    remaining,
    states: states.map((row) => {
      const [slot, ack, turn, buttons, finish] = row
      const input = {
        turn,
        tuck: !!(buttons & 1),
        brake: !!(buttons & 2),
        slide: !!(buttons & 4),
        jump: !!(buttons & 8),
      }
      const r = { finish }
      for (let i = 0; i < fields.length; i++) r[fields[i]] = row[i + 5]
      return { slot, ack, input, r }
    }),
  }
}
