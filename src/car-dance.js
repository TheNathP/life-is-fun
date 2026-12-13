import { Box3, Group } from 'three'

const beatsPerSecond = 1.9

export function createCarDance(scene) {
  const cars = scene.children
    .filter((node) => node.children.some((part) => /^Voiture_\d+_-_Carrosserie$/.test(part.name)))
    .map((node) => {
      // The GLB animates the parent along its route. This pivot only moves the car's visible parts.
      const parts = [...node.children]
      const pivot = new Group()
      pivot.add(...parts)

      const wheels = new Box3()
      for (const part of parts) {
        if (part.name.includes('_-_Roues_')) wheels.expandByObject(part)
      }
      if (wheels.isEmpty()) wheels.setFromObject(pivot)

      node.add(pivot)
      return { pivot, groundY: wheels.min.y }
    })

  let atRest = true
  return (elapsed, amount) => {
    if (amount === 0 && atRest) return
    atRest = amount === 0
    cars.forEach(({ pivot, groundY }, index) => {
      const beat = (elapsed * beatsPerSecond - index * 0.12) * 2 * Math.PI
      const pulse = Math.sin(beat) - 0.17 * Math.sin(2 * beat)
      const height = 1 + 0.26 * pulse * amount
      const spread = 1 / Math.sqrt(height)
      const length = spread * (1 + 0.08 * Math.cos(beat / 2) * amount)
      const width = 1 / (height * length)

      // Distribute the squash across X and Z at constant volume, anchored at the tires.
      pivot.scale.set(length, height, width)
      pivot.position.y = groundY * (1 - height)
    })
  }
}
