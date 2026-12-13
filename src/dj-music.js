const tracks = [
  '04-retrovision-puzzle-2024.mp3',
  '01-kisma-fingertips.mp3',
  '02-syn-cole-feel-good.mp3',
  '03-retrovision-campfire.mp3',
]
const trackFade = 0.18
const sceneFade = 1.15
const muteFade = 0.28
const volume = 0.42

function holdGainAt(gain, time) {
  if (gain.cancelAndHoldAtTime) {
    gain.cancelAndHoldAtTime(time)
  } else {
    const level = gain.value
    gain.cancelScheduledValues(time)
    gain.setValueAtTime(level, time)
  }
}

export function createDjMusic(baseUrl, onTrackChange) {
  const buffers = new Map()
  let context
  let musicGain
  let outputGain
  let voice
  let selected = 0
  let isPlaying = false
  let muted = false
  let request = 0

  function loadTrack(index) {
    if (!buffers.has(index)) {
      const buffer = fetch(`${baseUrl}music/${tracks[index]}`)
        .then((response) => {
          if (!response.ok) throw new Error(`Piste indisponible (${response.status})`)
          return response.arrayBuffer()
        })
        .then((bytes) => context.decodeAudioData(bytes))
        .catch((error) => {
          if (buffers.get(index) === buffer) buffers.delete(index)
          throw error
        })
      buffers.set(index, buffer)
    }
    return buffers.get(index)
  }

  function fadeOut(duration) {
    if (!voice) return
    const now = context.currentTime
    const { source, gain } = voice
    holdGainAt(gain.gain, now)
    gain.gain.linearRampToValueAtTime(0, now + duration)
    voice = undefined
    source.stop(now + duration)
  }

  function next() {
    if (!isPlaying) return false
    selected = (selected + 1) % tracks.length
    playSelected(true)
    return true
  }

  async function playSelected(isTrackChange = false) {
    if (!context) return
    const id = ++request
    const nextIndex = (selected + 1) % tracks.length
    // Keep the current and upcoming MP3 decoded, without keeping the whole playlist in memory.
    for (const index of buffers.keys()) {
      if (index !== selected && index !== nextIndex) buffers.delete(index)
    }
    try {
      const buffer = await loadTrack(selected)
      if (id !== request || !isPlaying) return

      const duration = isTrackChange ? trackFade : sceneFade
      fadeOut(trackFade)
      const now = context.currentTime
      const source = context.createBufferSource()
      const gain = context.createGain()
      source.buffer = buffer
      source.connect(gain)
      gain.connect(musicGain)
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
        if (voice?.source !== source) return
        voice = undefined
        if (id === request) next()
      }
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(volume, now + duration)
      source.start(now)
      voice = { source, gain }
      loadTrack(nextIndex).catch(() => {})
      if (isTrackChange) onTrackChange()
    } catch (error) {
      if (id === request) console.warn('Lecture de la musique indisponible.', error)
    }
  }

  return {
    unlock() {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext
      if (!AudioContext) return
      if (!context) {
        context = new AudioContext()
        musicGain = context.createGain()
        outputGain = context.createGain()
        outputGain.gain.value = muted ? 0 : 1
        musicGain.connect(outputGain)
        outputGain.connect(context.destination)
        if (isPlaying) playSelected()
      }
      if (context.state !== 'running') {
        context.resume().catch((error) => console.warn('Activation de l’audio indisponible.', error))
      }
      // Start loading the selected track while the camera is rotating.
      loadTrack(selected).catch(() => {})
    },
    setMuted(value) {
      muted = value
      if (!outputGain) return
      const now = context.currentTime
      const gain = outputGain.gain
      holdGainAt(gain, now)
      gain.linearRampToValueAtTime(muted ? 0 : 1, now + muteFade)
    },
    setPlaying(playing) {
      if (playing === isPlaying) return
      isPlaying = playing
      if (playing) {
        playSelected()
      } else {
        request += 1
        fadeOut(sceneFade)
      }
    },
    next,
    duckForHorn() {
      if (!voice) return
      const now = context.currentTime
      const gain = musicGain.gain
      holdGainAt(gain, now)
      gain.linearRampToValueAtTime(0.55, now + 0.028)
      gain.setValueAtTime(0.55, now + 0.49)
      gain.linearRampToValueAtTime(1, now + 0.78)
    },
  }
}
