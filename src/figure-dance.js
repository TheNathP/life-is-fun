import { MathUtils } from 'three'
import { createFigureWaves } from './figure-waves.js'

const spinDuration = 0.62
const djSpinDuration = 0.76
const firstWaveDuration = 0.56
const groupDanceDuration = 1.7
const flipDuration = 0.82
const flipPivotHeight = 0.65
export const speakerBouncesPerSecond = 2

export function createFigureDance(scene, renderScene, camera) {
  const figures = new Map()
  const speakers = []
  const makeWaves = createFigureWaves(renderScene, camera)
  const dj = scene.getObjectByName('DJ_-_Figurine')
  const djFloor = dj?.position.y
  const djRotation = dj?.quaternion.clone()
  let djTurn = 0
  let queuedDjTurns = 0
  let clickedCount = 0
  let groupTime
  scene.traverse((object) => {
    if (/^Figurine_\d+$/.test(object.name)) {
      figures.set(object, {
        origin: object.position.clone(),
        scale: object.scale.clone(),
        rotation: object.quaternion.clone(),
        phase: figures.size * 0.43,
        spinTime: spinDuration,
        clicked: false,
        waveTime: 0,
        updateWaves: makeWaves(object),
      })
    }
    if (/^DJ_-_Support_enceinte_\d+$/.test(object.name)) {
      speakers.push({ object, floor: object.position.y, scale: object.scale.clone() })
    }
  })

  function resetFigures() {
    clickedCount = 0
    groupTime = undefined
    for (const figure of figures.values()) {
      figure.clicked = false
      figure.spinTime = spinDuration
      figure.waveTime = 0
      figure.updateWaves()
    }
  }

  function update(time, amount, delta, funMode) {
    if (!funMode && clickedCount > 0) resetFigures()
    if (groupTime !== undefined) {
      groupTime += delta
      if (groupTime >= groupDanceDuration + flipDuration) resetFigures()
    } else if (clickedCount > 0 && clickedCount === figures.size &&
        [...figures.values()].every(({ waveTime }) => waveTime >= firstWaveDuration)) {
      groupTime = 0
    }

    const groupElapsed = groupTime ?? 0
    const groupProgress = Math.min(1, groupElapsed / groupDanceDuration)
    const baseMix = MathUtils.smoothstep(groupProgress, 0, 0.12) *
      (1 - MathUtils.smoothstep(groupProgress, 0.84, 1))
    const firstHop = Math.sin(Math.PI * MathUtils.smoothstep(groupProgress, 0.09, 0.4))
    const finale = MathUtils.smoothstep(groupProgress, 0.43, 0.86)
    const secondHop = Math.sin(Math.PI * finale)
    const windup = Math.sin(Math.PI * MathUtils.smoothstep(groupProgress, 0.02, 0.18))
    const landing = Math.sin(Math.PI * MathUtils.smoothstep(groupProgress, 0.82, 0.98))

    const flipProgress = MathUtils.clamp((groupElapsed - groupDanceDuration) / flipDuration, 0, 1)
    const flipMix = MathUtils.smoothstep(flipProgress, 0, 0.12) *
      (1 - MathUtils.smoothstep(flipProgress, 0.83, 1))
    const groupMix = Math.max(baseMix, flipMix)
    const flip = MathUtils.smootherstep(flipProgress, 0.22, 0.71)
    const flipHop = Math.sin(Math.PI * MathUtils.smoothstep(flipProgress, 0.14, 0.80))
    const flipWindup = Math.sin(Math.PI * MathUtils.smoothstep(flipProgress, 0.01, 0.18))
    const flipLanding = Math.sin(Math.PI * MathUtils.smoothstep(flipProgress, 0.77, 0.98))

    const beat = time * speakerBouncesPerSecond * Math.PI * 2
    for (const [object, figure] of figures) {
      const pulse = Math.sin(beat + figure.phase)
      const hop = Math.max(0, pulse)
      const squash = 1 + 0.055 * pulse * amount * (1 - groupMix)
        + 0.10 * secondHop - 0.16 * windup - 0.12 * landing
        + 0.10 * flipHop - 0.16 * flipWindup - 0.12 * flipLanding
      const previousSpinTime = figure.spinTime
      figure.spinTime = Math.min(spinDuration, figure.spinTime + delta)
      const turn = MathUtils.smoothstep(figure.spinTime, 0, spinDuration)
      object.position.copy(figure.origin)
      object.position.y += 0.22 * (hop * amount * (1 - groupMix) + 0.9 * Math.sin(turn * Math.PI))
        + 0.29 * firstHop + 0.66 * secondHop + 0.66 * flipHop
      object.quaternion.copy(figure.rotation)
      object.rotateY((turn + finale) * Math.PI * 2)
      object.rotateZ(0.20 * firstHop - 0.12 * secondHop)
      if (flip > 0 && flip < 1) {
        // The figure origin is at its feet. Flip around its torso in midair.
        object.translateY(flipPivotHeight)
        object.rotateX(-flip * Math.PI * 2)
        object.translateY(-flipPivotHeight)
      }
      object.scale.copy(figure.scale).multiplyScalar(1 / Math.sqrt(squash))
      object.scale.y = figure.scale.y * squash

      if (figure.clicked && figure.spinTime === spinDuration && groupTime === undefined) {
        figure.waveTime += delta - (figure.spinTime - previousSpinTime)
        figure.updateWaves(figure.waveTime)
      } else {
        figure.updateWaves()
      }
    }

    const bass = Math.max(0, Math.sin(beat))
    if (dj) {
      if (queuedDjTurns > 0) {
        djTurn += delta / djSpinDuration
        while (djTurn >= 1 && queuedDjTurns > 0) {
          djTurn -= 1
          queuedDjTurns -= 1
        }
        if (queuedDjTurns === 0) djTurn = 0
      }
      const turn = MathUtils.smootherstep(djTurn, 0, 1)
      const lift = Math.sin(Math.PI * turn)
      dj.position.y = djFloor + 0.055 * bass * amount + 0.09 * lift
      dj.quaternion.copy(djRotation)
      dj.rotateY(turn * Math.PI * 2)
      dj.rotateZ(0.13 * lift)
    }
    for (const { object, floor, scale } of speakers) {
      object.position.y = floor + 0.12 * bass * amount
      object.scale.set(scale.x * (1 - 0.025 * bass * amount), scale.y * (1 + 0.085 * bass * amount), scale.z)
    }
  }

  return {
    update,
    spinFigure(object) {
      const figure = figures.get(object)
      if (!figure) return false
      if (clickedCount === figures.size || figure.spinTime < spinDuration) return true
      if (!figure.clicked) {
        figure.clicked = true
        clickedCount += 1
      }
      figure.spinTime = 0
      figure.waveTime = 0
      return true
    },
    spinDj() {
      if (dj) queuedDjTurns += 1
    },
  }
}
