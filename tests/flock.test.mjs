import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Flock, LIMIT } from '../flock.js'

function simulate(flock, seconds, reduced = false) {
  const events = []
  let time = 0
  const cue = (name, n) => {
    if (name === 'baa') {
      assert.equal(n, flock.count)
      assert.ok(flock.herd.some(s => {
        const {jump} = flock.progress(s)
        return jump >= .5 && jump < .71
      }))
    }
    events.push({name,n,time})
  }
  for (let i=0; time<seconds; i++) {
    const dt = Math.min(seconds-time,[.016,.025,.08,.012][i%4])
    time += dt
    flock.tick(dt,cue,reduced)
    assert.ok(flock.herd.length<=12 && flock.front.length<=44)
  }
  return events
}

test('one tap crosses the fence once and exits without a crowd', () => {
  const flock = new Flock()
  flock.add(true,true)
  assert.equal(flock.count,0)
  const events = simulate(flock,8)
  assert.deepEqual(events.filter(e => e.name!=='step').map(e=>e.name),['jump','baa','land'])
  assert.equal(flock.count,1)
  assert.equal(flock.moving,false)
})

test('a short burst starts clearing before the last landing', () => {
  const single = new Flock(), rush = new Flock()
  single.add(true,true)
  for(let i=0;i<12;i++) rush.add(true,i===0)
  const normal = simulate(single,4).find(e=>e.name==='baa')
  const fast = simulate(rush,1.85).find(e=>e.name==='baa')
  assert.ok(fast.time < normal.time / 2)
  assert.ok(rush.front[0].leaving)
  assert.ok(rush.herd.length > 0)
  simulate(rush,8)
  assert.equal(rush.count,12)
  assert.equal(rush.moving,false)
})

test('a pause in tapping moves the front even if there is room left',()=>{
  const flock = new Flock()
  for(let i=0;i<13;i++) {
    flock.add(true,i===0)
    simulate(flock,.16)
  }
  assert.ok(flock.front.length > 1)
  const [first,second] = flock.front
  assert.equal(first.leaving,undefined)
  const rank = second.rank
  simulate(flock,.55)
  assert.ok(first.leaving)
  assert.ok(second.rank < rank)
  assert.ok(flock.herd.length > 0)
})

for (const capacity of [24,30]) {
  test('ongoing taps fill the screen and push the oldest arrivals off first, capacity '+capacity,()=>{
    const flock = new Flock()
    flock.capacity = capacity
    let left = 0, peak = 0
    for(let frame=0; frame<1100; frame++) {
      if (frame < 480 && frame%4===0) assert.ok(flock.add(true,!frame))
      const previous = [...flock.front]
      flock.tick(.04,()=>{})
      for (const s of previous) {
        if (!flock.front.includes(s)) {
          assert.equal(s.id,left++)
          assert.ok(s.exit >= 1)
        }
      }
      peak = Math.max(peak,flock.front.length)
      for(let i=1;i<flock.front.length;i++) {
        const a=flock.front[i-1], b=flock.front[i]
        assert.ok(a.slot < b.slot)
        assert.ok(a.rank < b.rank || a.exit > b.exit)
        assert.ok(!b.leaving || a.leaving)
      }
      if(frame===479) {
        assert.ok(left>20)
        assert.ok(peak>=capacity && peak<=44)
      }
    }
    assert.equal(left,120)
    assert.equal(flock.count,120)
    assert.equal(flock.moving,false)
  })
}

for(const reduced of [false,true]) {
  test('100 taps all count while the queue drains, reduced motion ' + reduced,()=>{
    const flock = new Flock()
    for(let i=0;i<LIMIT;i++) assert.ok(flock.add(true,i===0))
    assert.equal(flock.add(true),false)
    const events = simulate(flock,100,reduced)
    const calls = events.filter(e=>e.name==='baa')
    assert.deepEqual(calls.map(e=>e.n),Array.from({length:LIMIT},(_,i)=>i+1))
    assert.equal(flock.moving,false)
    if (reduced) assert.ok(calls[1].time > 1.9)
    const effects = events.filter(e=>e.name!=='baa')
    for(let i=1;i<effects.length;i++) assert.ok(effects[i].time-effects[i-1].time >= .48)
  })
}

test('auto calls alone do not accelerate or collect',()=>{
  const flock = new Flock()
  for(let i=0;i<20;i++) flock.add()
  simulate(flock,10)
  assert.equal(flock.speed,1)
  assert.ok(flock.front.every(s=>!s.crowd))
  simulate(flock,30)
  assert.equal(flock.count,20)
  assert.equal(flock.moving,false)
})

test('reset mid-rush removes all pending jumps and foreground faces',()=>{
  const flock = new Flock()
  for(let i=0;i<30;i++) flock.add(true)
  simulate(flock,3)
  assert.ok(flock.front.length && flock.herd.length)
  flock.reset()
  assert.deepEqual(simulate(flock,6),[])
  assert.equal(flock.count,0)
  assert.equal(flock.moving,false)
})
