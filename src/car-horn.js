import { Color, MathUtils, Vector3 } from 'three'
import hornSound from './assets/sounds/car-horn.mp3?url'
import { carInk } from './comic-style.js'

const hornVolume = 0.95
const muteFadeMs = 180

export function createCarHorn(viewport, camera) {
  const effects = new Set()
  const projected = new Vector3()
  const sound = new Audio(hornSound)
  sound.preload = 'auto'
  sound.volume = hornVolume
  let muted = false
  let volumeFade

  function position({ image, origin }) {
    projected.copy(origin).project(camera)
    image.style.left = `${(projected.x + 1) * 50}%`
    image.style.top = `${(1 - projected.y) * 50}%`
    image.style.visibility = Math.abs(projected.z) <= 1 ? 'visible' : 'hidden'
  }

  return {
    setMuted(value) {
      muted = value
      const target = muted ? 0 : hornVolume
      if (sound.paused || sound.ended) {
        sound.volume = target
        volumeFade = undefined
      } else {
        volumeFade = { start: performance.now(), from: sound.volume, target }
      }
    },
    trigger(point, bodyMaterial, progress) {
      if (!muted) {
        // Start just before the first honk, after the silence in the recording.
        sound.currentTime = 0.045
        sound.play().catch((error) => {
          if (error.name !== 'AbortError') console.warn('Lecture du klaxon indisponible.', error)
        })
      }

      const image = document.createElement('span')
      image.className = 'car-horn'
      image.setAttribute('aria-hidden', 'true')
      const color = bodyMaterial.color.clone().lerp(new Color(carInk(bodyMaterial)),
        MathUtils.smoothstep(progress, 0.35, 0.75))
      image.style.color = color.getStyle()
      const effect = { image, origin: point.clone().add(new Vector3(0, 0.58, 0)) }
      effects.add(effect)
      position(effect)
      viewport.append(image)
      const animation = image.animate([
        { opacity: 0, transform: 'translate(-46%, -95%) scale(0.55)' },
        { offset: 0.06, opacity: 1, transform: 'translate(-42%, -108%) scale(0.92)' },
        { offset: 0.30, opacity: 0.65, transform: 'translate(-39%, -118%) scale(0.73)' },
        { offset: 0.39, opacity: 1, transform: 'translate(-33%, -130%) scale(1.04)' },
        { opacity: 0, transform: 'translate(-17%, -163%) scale(0.72)' },
      ], { duration: 720, easing: 'linear', fill: 'both' })
      const cleanup = () => {
        effects.delete(effect)
        image.remove()
      }
      animation.finished.then(cleanup, cleanup)
    },
    update() {
      if (volumeFade) {
        const { start, from, target } = volumeFade
        const progress = MathUtils.smoothstep(performance.now() - start, 0, muteFadeMs)
        sound.volume = MathUtils.lerp(from, target, progress)
        if (progress === 1) {
          if (muted) sound.pause()
          volumeFade = undefined
        }
      }
      if (effects.size === 0) return
      camera.updateWorldMatrix(true, false)
      for (const effect of effects) position(effect)
    },
  }
}
