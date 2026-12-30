import { Flock, LIMIT } from './flock.js'
import { scene } from './scene.js'
import { sound } from './sound.js'

const $ = id => document.getElementById(id)
const icon = (id, name) => $(id).querySelector('use').setAttribute('href', '#' + name)
const label = (id, text) => $(id).querySelector('span').textContent = text
const defaults = {
  mode:'auto', interval:8, minutes:0,
  master:38, voice:50, effects:38, wind:10, music:30,
  voiceOn:true, effectsOn:true, windOn:true, musicOn:true
}
const prefs = {...defaults}
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const reduced = () => prefs.reduce ?? motion.matches
try {
  const saved = JSON.parse(localStorage.getItem('meadow') || '{}')
  for (const key of Object.keys(defaults)) {
    if (typeof saved[key] !== typeof defaults[key]) continue
    if (typeof saved[key] === 'number' && !(saved[key] >= 0 && saved[key] <= 100)) continue
    prefs[key] = saved[key]
  }
  if (typeof saved.reduce === 'boolean') prefs.reduce = saved.reduce
} catch {}
if (![0,15,30,60].includes(prefs.minutes)) prefs.minutes = 0
if (prefs.mode !== 'hand') prefs.mode = 'auto'
prefs.interval = Math.max(3, Math.min(30, prefs.interval))

let status = 'idle', frame, previous, next, remaining = prefs.minutes * 60
let noticeTimeout, dimTimeout, viewing = false, drawnAt = 0
const flock = new Flock()
const draw = scene(flock, document.querySelector('canvas'), () => status === 'idle', reduced)
const audio = sound(prefs, notify)
const panel = $('panel')

function notify(text) {
  clearTimeout(noticeTimeout)
  $('notice').textContent = text
  $('notice').hidden = false
  noticeTimeout = setTimeout(() => $('notice').hidden = true, 2800)
}

function activity() {
  document.body.classList.remove('dim')
  document.body.classList.add('active')
  clearTimeout(dimTimeout)
  dimTimeout = setTimeout(() => {
    if (status !== 'running' || panel.open) return
    document.body.classList.remove('active')
    document.body.classList.add('dim')
  }, 6500)
}
for (const type of ['pointermove','pointerdown','keydown','focusin']) {
  document.addEventListener(type, activity, {passive:true})
}

function showTime() {
  let hint = ''
  if (status === 'running') {
    if (prefs.minutes) {
      const seconds = Math.ceil(Math.max(0,remaining))
      hint = '残り ' + Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0')
    } else if (prefs.mode === 'hand' && !flock.moving) hint = 'タップでひつじを呼ぶ'
  } else if (status === 'paused') hint = 'タップで再開'
  else if (prefs.mode === 'hand') hint = 'タップでひつじを呼ぶ'
  else hint = 'タップではじめる'
  if ($('hint').textContent !== hint) $('hint').textContent = hint
}

function refresh() {
  icon('start', status === 'running' ? 'pause' : 'play')
  label('start', {idle:'はじめる', running:'一時停止', paused:'再開', ended:'はじめる'}[status])
  $('seconds').value = prefs.interval + '秒'
  $('minutes').value = prefs.minutes
  $('interval').value = prefs.interval
  $('reduce').checked = reduced()
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed',button.dataset.mode === prefs.mode)
  }
  $('field').setAttribute('aria-label',prefs.mode === 'hand' ? 'ひつじを呼ぶ' : '牧場で再生')
  showTime()
}

function run(now) {
  const seconds = Math.max(0, (now - previous) / 1000)
  previous = now
  if (prefs.minutes) {
    remaining -= seconds
    if (remaining <= 0) {
      status = 'ended'
      audio.stop(Math.max(.07, 8 + remaining), true)
      refresh()
      return
    }
    showTime()
  }
  // Drop missed animation frames instead of fast-forwarding the queue.
  const dt = Math.min(.08, seconds)
  if (prefs.mode === 'auto') {
    next -= dt
    if (next <= 0) {
      flock.add()
      next = prefs.interval
    }
  }
  const old = flock.count
  if (flock.moving) {
    flock.tick(dt, audio.cue, reduced())
    if (!flock.moving) showTime()
    if (old !== flock.count) {
      $('total').value = flock.count
      $('total').style.setProperty('--digits', String(flock.count).length)
    }
    if (now - drawnAt >= (reduced() ? 32 : 15) || old !== flock.count || !flock.moving) {
      draw()
      drawnAt = now
    }
  }
  frame = requestAnimationFrame(run)
}

function start(manual = false) {
  const initial = status === 'idle'
  if (status !== 'running') {
    if (status === 'ended') remaining = prefs.minutes * 60
    if (initial || status === 'ended') next = !initial && !flock.moving && !manual ? 0 : prefs.interval
    if (initial && (manual || prefs.mode === 'auto')) flock.add(manual && prefs.mode === 'hand', true)
    status = 'running'
    audio.start(remaining)
    refresh()
    previous = performance.now()
    frame = requestAnimationFrame(run)
    draw()
  }
  if (manual && !initial && !flock.add(prefs.mode === 'hand')) notify('一度に呼べるのは' + LIMIT + '匹までです')
  showTime()
  activity()
}

function stop(reset = false) {
  cancelAnimationFrame(frame)
  audio.stop(.07, reset)
  if (reset) {
    flock.reset()
    $('total').value = 0
    $('total').style.removeProperty('--digits')
    remaining = prefs.minutes * 60
    $('notice').hidden = true
  }
  status = reset ? 'idle' : 'paused'
  refresh()
  draw()
  activity()
}

$('start').onclick = () => {
  panel.close()
  if (status === 'running') stop()
  else start()
}
$('reset').onclick = () => {
  panel.close()
  stop(true)
}
$('field').onclick = () => {
  if (viewing) return view(false)
  start(status !== 'paused' && (prefs.mode === 'hand' || status === 'running'))
}

function save() {
  try { localStorage.setItem('meadow', JSON.stringify(prefs)) } catch {}
  refresh()
}
function setTimer(minutes) {
  prefs.minutes = minutes
  remaining = minutes * 60
  audio.deadline(remaining)
  save()
}
for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = () => {
    const changed = prefs.mode !== button.dataset.mode
    prefs.mode = button.dataset.mode
    save()
    if (changed) next = !flock.moving && prefs.mode === 'auto' ? 0 : prefs.interval
    if (prefs.mode === 'auto' && status !== 'running') start()
  }
}

function openPanel(mix) {
  $('preferences').hidden = mix
  $('mixer').hidden = !mix
  $('panel-title').textContent = mix ? 'サウンド設定' : '設定'
  if (!panel.open) panel.showModal()
  panel.scrollTop = 0
  $('close').focus()
}
$('open-sound').onclick = () => openPanel(true)
$('back').onclick = $('settings').onclick = () => openPanel(false)
$('close').onclick = () => panel.close()
panel.onclick = e => {
  const rect = panel.getBoundingClientRect()
  if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) panel.close()
}
panel.onclose = activity
$('interval').oninput = e => {
  next = prefs.interval = Number(e.target.value)
  save()
}
$('minutes').onchange = e => setTimer(Number(e.target.value))
$('reduce').onchange = e => {
  prefs.reduce = e.target.checked
  save()
  draw()
}
motion.onchange = refresh

const mixer = {master:'マスター音量', voice:'ひつじの鳴き声', effects:'効果音', wind:'環境音', music:'BGM'}
function mixLevels() {
  audio.levels()
  const silent = !prefs.master || !Object.keys(mixer).some(k => prefs[k+'On'] && prefs[k])
  icon('open-sound', silent ? 'muted' : 'volume')
}
for (const [key, name] of Object.entries(mixer)) {
  const row = document.createElement('label')
  row.textContent = name
  const slider = document.createElement('input')
  slider.type = 'range'
  slider.id = key
  slider.setAttribute('aria-label', name)
  slider.value = prefs[key]
  const value = document.createElement('output')
  value.value = prefs[key] + '%'
  row.append(value)
  if (key !== 'master') {
    const on = document.createElement('input')
    on.type = 'checkbox'
    on.id = key + 'On'
    row.htmlFor = on.id
    on.setAttribute('role','switch')
    on.setAttribute('aria-label',name)
    on.checked = prefs[on.id]
    on.onchange = () => {
      prefs[on.id] = on.checked
      mixLevels()
      save()
    }
    row.append(on)
  } else row.htmlFor = key
  slider.oninput = () => {
    prefs[key] = Number(slider.value)
    value.value = slider.value + '%'
    mixLevels()
    save()
  }
  $('mixer').append(row, slider)
}

function view(enable) {
  viewing = enable
  document.body.classList.toggle('view', viewing)
  $('field').setAttribute('aria-label', viewing ? '鑑賞モードを終了' : '牧場にひつじを呼ぶ')
  if (viewing) {
    $('field').focus()
    notify('画面をタップして操作に戻る')
  } else {
    $('notice').hidden = true
    activity()
  }
}
$('watch').onclick = () => { panel.close(); view(true) }
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return
  if (viewing) view(false)
})
const root = document.documentElement
const fullscreen = () => document.fullscreenElement || document.webkitFullscreenElement
const requestFull = root.requestFullscreen || root.webkitRequestFullscreen
if (!requestFull) $('full').setAttribute('aria-label','全画面で鑑賞')
$('full').onclick = async () => {
  panel.close()
  if (!requestFull) return view(true)
  try {
    if (fullscreen()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document)
    else await requestFull.call(root)
  } catch {
    notify('このブラウザでは全画面表示ができません')
  }
}
function syncFull() {
  icon('full', fullscreen() ? 'shrink' : 'expand')
  $('full').setAttribute('aria-label',fullscreen() ? '全画面を終了' : '全画面表示')
  label('full',fullscreen() ? '全画面を終了' : '全画面')
  $('full').title = $('full').getAttribute('aria-label')
}
document.addEventListener('fullscreenchange',syncFull)
document.addEventListener('webkitfullscreenchange',syncFull)
for (const button of document.querySelectorAll('.round')) button.title = button.getAttribute('aria-label')
mixLevels()
refresh()
