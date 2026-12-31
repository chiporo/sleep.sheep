const wool = new Image()
const fence = new Image()
wool.src = './assets/sheep.webp'
fence.src = './assets/fence.webp'

const mix = (a,b,t) => a + (b-a) * t
const smooth = t => t*t*(3-2*t)
const clamp = t => Math.max(0,Math.min(1,t))
const jitter = seed => Math.sin(seed * 45.53 + 6.12)

export function scene(flock, canvas, idle, reduced) {
  const ctx = canvas.getContext('2d')
  let width, height, size, ground, rails, cols, rows, panel
  const soft = []
  const pad = 64
  const blend = document.createElement('canvas').getContext('2d')

  function resize() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(4000000 / (width * height)))
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    size = Math.min(width * .276, height * .213)
    panel = Math.min(size * .98, width * .235)
    rails = width >= 720 && width > height * 1.07 ? 3 : 2
    ground = height * .685
    cols = Math.max(3, Math.min(7, Math.round(Math.sqrt(14 * width / height))))
    rows = Math.min(Math.ceil(height / (width / cols * .51)), Math.floor(30 / cols))
    flock.capacity = cols * rows
    draw()
  }

  // A separable binomial blur keeps the full-resolution alpha edges, including
  // on browsers without Canvas filters. Each pass adds step² to the variance.
  function soften(source, dest, dx, dy) {
    dest.clearRect(0,0,source.width,source.height)
    dest.globalCompositeOperation = 'lighter'
    const weights = [1,4,6,4,1]
    for (let i=-2; i<=2; i++) {
      dest.globalAlpha = weights[i+2] / 16
      dest.drawImage(source,dx*i,dy*i)
    }
  }

  function prepare() {
    if (soft.length) return
    const layer = () => {
      const c = document.createElement('canvas')
      c.width = wool.width + pad*2
      c.height = wool.height + pad*2
      return c.getContext('2d')
    }
    const scratch = layer()
    let source = layer()
    source.drawImage(wool,pad,pad)
    soft.push({ radius:0, image:source.canvas })
    let variance = 0
    for (const step of [1,2,3,5,8,12,18]) {
      soften(source.canvas,scratch,step,0)
      source = layer()
      soften(scratch.canvas,source,0,step)
      variance += step*step
      soft.push({ radius:Math.sqrt(variance), image:source.canvas })
    }
    blend.canvas.width = source.canvas.width
    blend.canvas.height = source.canvas.height
    draw()
  }

  function defocused(radius) {
    let i = 1
    while (i < soft.length-1 && radius > soft[i].radius) i++
    const a = soft[i-1], b = soft[i]
    const f = clamp((radius-a.radius)/(b.radius-a.radius))
    // Interpolate premultiplied colors offscreen so the wool stays opaque.
    blend.globalCompositeOperation = 'copy'
    blend.globalAlpha = 1-f
    blend.drawImage(a.image,0,0)
    blend.globalCompositeOperation = 'lighter'
    blend.globalAlpha = f
    blend.drawImage(b.image,0,0)
    return blend.canvas
  }

  function shadow(x, y, width, opacity) {
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(width * .56, width * .066)
    const shade = ctx.createRadialGradient(0,0,0,0,0,1)
    shade.addColorStop(0,'rgba(4,16,21,' + opacity + ')')
    shade.addColorStop(1,'rgba(4,16,21,0)')
    ctx.fillStyle = shade
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }

  function sheep(x, y, w, stride = 0, tilt = 0, blur = 0) {
    if (!wool.naturalWidth || x < -.57*w || x > width + .57*w || y - .85*w > height) return
    ctx.save()
    ctx.translate(x,y - Math.abs(stride) * w * .012)
    ctx.rotate(tilt)
    ctx.scale(w / 1300,w / 1300)
    ctx.translate(-698,-1067)
    const sprite = blur > 0 && soft.length ? defocused(blur) : wool
    const margin = sprite === wool ? 0 : pad
    const sx = wool.width / 1396, sy = wool.height / 1127
    const px = margin / sx, py = margin / sy
    // Ease out the leg motion as the strokes soften into the fleece.
    const swing = stride * (1 - smooth(clamp(blur/5)))
    if (!swing) {
      ctx.drawImage(sprite,-px,-py,1396+2*px,1127+2*py)
    } else {
      ctx.drawImage(sprite,0,0,sprite.width,margin+915*sy,-px,-py,1396+2*px,py+915)
      for (const [leg,sign] of [[387,1],[566,-1],[886,-1],[1036,1]]) {
        ctx.save()
        ctx.translate(leg,911)
        ctx.rotate(sign * swing * .21)
        ctx.drawImage(sprite,margin+(leg-66)*sx,margin+911*sy,132*sx,216*sy+margin,-66,0,132,216+py)
        ctx.restore()
      }
    }
    ctx.restore()
  }

  function lane(s) {
    const offset = !s.side ? 0 : rails === 3 ? [0,-1,1][s.id%3] : (s.id%2 ? -.5 : .5)
    return width / 2 + offset * panel * .744
  }

  function approach(s, walk, still) {
    const end = lane(s) - panel * .31
    const start = width * .135 + (lane(s) - width/2) * .6
    const x = mix(start,end,walk)
    const w = size * mix(.695,1.02,walk)
    const y = ground - mix(height * .088, panel * .25, walk)
    ctx.save()
    ctx.globalAlpha = clamp(walk * 5)
    shadow(x,y,w,.4)
    sheep(x,y,w,still ? 0 : Math.sin(s.age * 7.9))
    ctx.restore()
  }

  function fly(s, t, still) {
    const rise = 4 * t * (1 - t)
    const x = lane(s) + mix(-.31,.31,t) * panel
    const y = ground + mix(-.25,.38,t) * panel
    const w = size * mix(1.02,1.28,t)
    shadow(x,y,w,.48 - .32 * rise)
    sheep(x,y - panel * .67 * rise,w,0,still ? 0 : -.095 * Math.sin(t * Math.PI * 2))
  }

  function place(s) {
    const cell = width / cols
    const row = Math.floor(s.slot / cols)
    const col = cols - 1 - s.slot % cols
    const x = cell * (col + .5 + (row%2 ? .115 : -.115) + jitter(s.id) * .048)
    // A fractional rank moves each row towards the viewer without swapping lanes.
    const depth = (s.rank / cols + .23) / rows
    const w = cell * (1.34 + jitter(s.id + 4) * .055 - depth * .064)
    const y = height * (1 - depth) + w * (.43 + .022 * jitter(s.id + 3))
    return {x, y, w}
  }

  function foreground(s, still) {
    const x0 = lane(s) + panel * .31
    const y0 = ground + panel * .38
    const w0 = size * 1.28
    const stride = still ? 0 : Math.sin(s.time * 8.6)
    if (!s.crowd) {
      const t = clamp(s.time / 3.3)
      const depth = t * (.42 + .58*t)
      const w = mix(w0, size * 3.3,depth)
      const x = mix(x0,width + w * .6,depth)
      const y = mix(y0,height + w * .27,depth)
      shadow(x,y,w,.42)
      const focus = smooth(clamp((depth-.15)/.76))
      sheep(x,y,w,stride,0,still ? 0 : 20*focus)
      return
    }
    const target = place(s)
    const t = smooth(clamp(s.time / .92))
    const away = s.exit || 0
    const push = away * (.46 + .54 * away)
    const w = mix(w0,target.w,t) * (1 + (still ? .08 : .36) * push)
    const x = mix(x0,target.x,t) + target.w * .24 * push
    const y = mix(y0,target.y,t) + target.w * 1.02 * push
    if (t < 1) shadow(x,y,w,.32)
    const tilt = still ? 0 : jitter(s.id + 5) * .072 * t
    const front = smooth(clamp(1-s.rank/cols)) * t
    const blur = still ? 0 : 5*front + 15*smooth(clamp(away/.66))
    sheep(x,y,w,stride * (away ? 1 : 1-t),tilt,blur)
  }

  function draw() {
    ctx.clearRect(0,0,width,height)
    const still = reduced()
    const flying = []
    if (idle()) approach(flock.preview,flock.progress(flock.preview).walk,true)
    for (let i=flock.herd.length-1; i>=0; i--) {
      const s = flock.herd[i]
      const {walk,jump} = flock.progress(s)
      if (walk !== undefined) approach(s,walk,still)
      else if (jump < .5) fly(s,jump,still)
      else flying.push([s,jump])
    }
    for (let i=0; i<rails; i++) {
      const x = width / 2 + (i - (rails-1)/2) * panel * .744
      shadow(x,ground,panel,.47)
      if (fence.naturalWidth) ctx.drawImage(fence,x - panel*.5,ground - panel*.47,panel,panel*.525)
    }
    for (const [s,t] of flying) fly(s,t,still)
    // Paint the newest arrivals first, including those still settling or leaving.
    let coverage = 0
    for (let i = flock.front.length - 1; i >= 0; i--) {
      const s = flock.front[i]
      foreground(s,still)
      if (s.crowd) coverage += clamp(s.time / .92) * (1 - (s.exit || 0))
    }
    if (coverage) {
      ctx.fillStyle = 'rgba(9,22,42,' + .33 * clamp(coverage / flock.capacity) + ')'
      ctx.fillRect(0,0,width,height)
    }
    document.body.classList.toggle('packed',coverage >= cols * (rows-2))
  }
  wool.onload = prepare
  fence.onload = draw
  new ResizeObserver(resize).observe(canvas)
  resize()
  if (wool.complete && wool.naturalWidth) prepare()
  return draw
}
