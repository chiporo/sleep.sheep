const clips = ['baa1','baa2','baa3','step','land','music','wind']
const channels = ['voice','effects','music','wind']

export function sound(prefs, notify) {
  let ctx, master, sleep, playing = false, fadeEnd = 0, loopStart = 0, elapsed = 0
  let voiceUntil = 0, effectUntil = 0
  const gains = {}, buffers = {}, loops = {}, active = new Set()

  function levels() {
    if (!ctx) return
    const now = ctx.currentTime
    for (const key of channels) {
      const level = prefs[key + 'On'] ? prefs[key] / 100 : 0
      gains[key].gain.setTargetAtTime(level, now, .035)
    }
    if (playing) master.gain.setTargetAtTime(prefs.master / 100, now, .08)
  }

  function play(key, channel, loop = false, rate = 1, volume = 1) {
    if (!playing || !buffers[key]) return
    const source = ctx.createBufferSource()
    source.buffer = buffers[key]
    source.loop = loop
    source.playbackRate.value = rate
    const strength = ctx.createGain()
    strength.gain.value = volume
    source.connect(strength).connect(gains[channel])
    active.add(source)
    source.onended = () => {
      source.disconnect()
      strength.disconnect()
      active.delete(source)
    }
    source.start(0, loop ? elapsed % source.buffer.duration : 0)
    return source
  }

  function background() {
    for (const key of ['wind','music']) {
      if (!loops[key] && buffers[key]) loops[key] = play(key, key, true)
    }
  }

  async function load(key) {
    try {
      const response = await fetch('./assets/' + key + '.mp3')
      if (!response.ok) throw Error()
      buffers[key] = await ctx.decodeAudioData(await response.arrayBuffer())
      if (playing) background()
    } catch {
      notify('一部の音を読み込めませんでした')
    }
  }

  // Keep the fade on the audio clock even if background tabs stop drawing.
  function deadline(seconds) {
    if (!playing) return
    const now = ctx.currentTime
    sleep.gain.cancelScheduledValues(now)
    sleep.gain.setValueAtTime(1, now)
    if (seconds > 0) {
      sleep.gain.setValueAtTime(1, now + seconds)
      sleep.gain.linearRampToValueAtTime(0, now + seconds + 8)
    }
  }

  function start(seconds) {
    if (playing) return
    if (!ctx) {
      if (!window.AudioContext && !window.webkitAudioContext) {
        notify('このブラウザでは音を再生できません')
        return
      }
      ctx = new (window.AudioContext || window.webkitAudioContext)()
      master = ctx.createGain()
      master.gain.value = 0
      sleep = ctx.createGain()
      master.connect(sleep).connect(ctx.destination)
      for (const key of channels) {
        gains[key] = ctx.createGain()
        gains[key].connect(master)
      }
      clips.forEach(load)
    }
    ctx.resume().catch(() => notify('音の再生を開始できませんでした'))
    voiceUntil = effectUntil = 0
    playing = true
    loopStart = ctx.currentTime
    if (fadeEnd > loopStart) {
      for (const source of active) source.stop()
    }
    master.gain.cancelScheduledValues(loopStart)
    master.gain.setValueAtTime(0, loopStart)
    deadline(seconds)
    levels()
    background()
  }

  function stop(duration = .07, reset = false) {
    if (ctx && (playing || fadeEnd > ctx.currentTime)) {
      const now = ctx.currentTime
      if (playing) elapsed += now - loopStart
      playing = false
      fadeEnd = now + duration
      const amplitude = master.gain.value
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(amplitude, now)
      master.gain.linearRampToValueAtTime(0, fadeEnd)
      for (const source of active) source.stop(fadeEnd)
      loops.wind = loops.music = null
    }
    if (reset) elapsed = 0
  }

  function cue(key, count) {
    if (!playing) return
    if (key === 'baa') {
      // Never stack bleats in a rush. Counts still advance on every crossing.
      if (!prefs.voiceOn || ctx.currentTime < voiceUntil) return
      const voice = play('baa' + (1 + (count-1) % 3), 'voice', false, .96)
      if (voice) voiceUntil = ctx.currentTime + voice.buffer.duration / .96 + .1
    } else if (prefs.effectsOn && ctx.currentTime >= effectUntil) {
      effectUntil = ctx.currentTime + (key === 'land' ? .62 : .45)
      if (key === 'jump') play('step', 'effects', false, 1.15, .85)
      else play(key, 'effects', false, key === 'step' ? .94 : 1, key === 'step' ? .56 : 1)
    }
  }

  return { start, stop, cue, levels, deadline }
}
