import { Group, MathUtils } from 'three'

export const wallBuildings = { Cube004: 1, Cube005: 2, Cube006: 2, Cube007: 3, Cube008: 4, Cube009: 5, Cube011: 6 }
const trimBuildings = { Cube010: 1, Cube012: 1, Cube013: 1 }
const risingFirst = new Set([4, 2, 6]) // Blue, purple, pink.
const sidewalkHeight = 0.8
const heightChange = 0.10
const firstChangeDuration = 0.28
const changeDuration = 0.14
const holdDuration = 1
const firstPoseDuration = firstChangeDuration + holdDuration
const poseDuration = changeDuration + holdDuration
const firstInversionMidpoint = firstPoseDuration + changeDuration / 2

export function buildingFor(name) {
  return wallBuildings[name] ?? trimBuildings[name]
    ?? Number(name.match(/^B([1-6])_/)?.[1] ?? (name.startsWith('pac') ? 1 : 0))
}

export function createBuildingDance(scene) {
  const first = new Group()
  const second = new Group()
  first.position.y = second.position.y = sidewalkHeight

  for (const part of [...scene.children]) {
    const building = buildingFor(part.name)
    if (!building) continue

    const group = risingFirst.has(building) ? first : second
    part.position.y -= sidewalkHeight
    group.add(part)
  }
  scene.add(first, second)

  return (time, amount) => {
    let pose
    if (time < firstPoseDuration) {
      pose = heightChange * MathUtils.smootherstep(time, 0, firstChangeDuration)
    } else {
      const cycleTime = time - firstPoseDuration
      const step = Math.floor(cycleTime / poseDuration)
      const target = step % 2 === 0 ? -heightChange : heightChange
      const blend = MathUtils.smoothstep(cycleTime - step * poseDuration, 0, changeDuration)
      pose = MathUtils.lerp(-target, target, blend)
    }

    // The sway crosses center halfway through each inversion, including the first one.
    const phaseOffset = (firstInversionMidpoint - poseDuration) * MathUtils.smoothstep(time, 0, firstPoseDuration)
    const phase = Math.PI * (time - phaseOffset) / poseDuration
    const sway = Math.sin(phase) * MathUtils.smootherstep(time, 0, firstChangeDuration)

    const stretch = pose * amount
    first.scale.y = 1 + stretch
    second.scale.y = 1 - stretch
    return sway * amount
  }
}
