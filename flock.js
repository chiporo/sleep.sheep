export const LIMIT = 100
const WALK = 2.55, JUMP = 2.1
const CROSS = WALK + JUMP / 2
const LAND = WALK + JUMP

// Each traveller has one continuous clock, from the far hillside to landing.
// Only the approach and the flight accelerate. The front of the field moves slowly.
export class Flock {
  constructor() {
    this.capacity = 30
    this.reset()
  }

  reset() {
    this.preview = {age:.94,id:0}
    this.count = 0
    this.serial = 0
    this.pending = []
    this.herd = []
    this.front = []
    this.heat = 0
    this.sinceTap = Infinity
    this.spacing = 0
    this.flow = 0
    this.foot = 0
    this.slot = 0
    this.speed = 1
  }

  get moving() { return this.pending.length + this.herd.length + this.front.length > 0 }

  add(manual = false, first = false) {
    if (this.pending.length + this.herd.length >= LIMIT) return false
    if (manual) {
      if (this.sinceTap < .92) {
        this.heat = Math.min(6, this.heat + 1.45)
        for (const s of this.herd) if (s.manual) s.crowd = true
      } else this.heat = 0
      this.sinceTap = 0
    }
    const crowd = manual && (this.heat > 0 || this.front.some(s => s.crowd && !s.leaving))
    const s = { id:this.serial++, manual, crowd, side:crowd, age:first ? this.preview.age : 0 }
    this.pending.push(s)
    this.dispatch()
    return true
  }

  dispatch() {
    if (!this.pending.length || this.herd.length >= 12) return
    if (this.spacing > 0 && this.herd.length) return
    const s = this.pending.shift()
    this.herd.push(s)
    this.spacing = s.crowd ? .82 : 1.16
  }

  tick(dt, sound, reduced = false) {
    this.sinceTap += dt
    if (this.sinceTap > .92) this.heat = Math.max(0, this.heat - 1.8 * dt)
    const pressure = Math.max(this.heat, Math.min(6, this.pending.filter(s => s.crowd).length * .8))
    const target = 1 + Math.min(reduced ? .7 : 4.3, pressure * .83)
    this.speed += (target - this.speed) * Math.min(1, dt * (target > this.speed ? 7 : 1.3))
    const advance = dt * this.speed
    this.spacing -= advance
    this.dispatch()
    this.foot -= dt
    const effect = key => {
      if (this.foot > 0) return
      sound(key)
      this.foot = key === 'land' ? .62 : .49
    }

    for (const s of this.herd) {
      const before = s.age
      s.age += advance
      if (before < WALK && s.age >= WALK) effect('jump')
      if (before < CROSS && s.age >= CROSS) sound('baa', ++this.count)
      if (s.age >= LAND) {
        effect('land')
        s.time = 0
        if (s.crowd) {
          // Keep a fixed column. Only the distance to the front changes.
          s.slot = this.slot++
          s.rank = 0
          for (let i = this.front.length - 1; i >= 0; i--) {
            const tail = this.front[i]
            if (tail.crowd && !tail.leaving) {
              s.rank = tail.rank + 1
              break
            }
          }
        }
        this.front.push(s)
      }
    }
    while (this.herd[0]?.age >= LAND) this.herd.shift()
    if (this.herd.some(s => s.age < WALK - .5) || this.front.some(s => !s.crowd)) effect('step')

    this.advanceFront(dt, reduced)
    if (!this.moving) {
      this.slot = 0
      this.speed = 1
      this.heat = 0
      this.sinceTap = Infinity
    }
  }

  advanceFront(dt, reduced) {
    const queue = this.front.filter(s => s.crowd && !s.leaving)
    const occupancy = (queue.at(-1)?.rank ?? -1) + 1
    // Keep a little forward pressure as the flock grows. At capacity,
    // clear space at least as fast as the fastest arrivals.
    const pressure = Math.max(0, (occupancy / this.capacity - .38) * 2.1)
      + Math.max(0, occupancy - this.capacity + 2) * 2.2
    const drain = this.sinceTap >= .45 ? 3.8 + Math.min(1.5, occupancy * .05) : 0
    const pace = Math.min(reduced ? 3 : 9, Math.max(pressure, drain))
    this.flow += (pace - this.flow) * Math.min(1, dt * 7)
    const distance = queue[0]?.time >= .72 ? this.flow * dt : 0
    for (const s of this.front) {
      s.time += dt
      if (!s.crowd) continue
      if (!s.leaving) {
        s.rank = Math.max(0, s.rank - distance)
        if (s.rank === 0 && distance > 0) {
          s.leaving = true
          s.exit = 0
          s.duration = reduced ? 1.2 : .95
        }
      }
      if (s.leaving) s.exit += dt / s.duration
    }
    this.front = this.front.filter(s => s.crowd ? (!s.leaving || s.exit < 1) : s.time < 3.3)
    if (!queue.length) this.flow = 0
  }

  progress(s) {
    return s.age < WALK ? { walk:s.age / WALK } : { jump:(s.age - WALK) / JUMP }
  }
}
