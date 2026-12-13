import { Group, Mesh, Quaternion, Vector3 } from 'three'

// The lamp model has a 9 cm pedestal with the shaft seated inside it.
const pedestalHeight = 0.09
const beatsPerSecond = 1.35

export function createLampDance(scene, camera) {
  const pivots = []
  for (const lamp of scene.children) {
    if (!lamp.isMesh || !lamp.name.startsWith('Lampadaire_')) continue

    const geometry = lamp.geometry
    const positions = geometry.getAttribute('position')
    const indices = geometry.index?.array ?? Array.from({ length: positions.count }, (_, i) => i)
    const pedestal = []
    const fixture = []
    for (let i = 0; i < indices.length; i += 3) {
      const triangle = [indices[i], indices[i + 1], indices[i + 2]]
      const top = Math.max(...triangle.map((vertex) => positions.getY(vertex)))
      const part = top <= pedestalHeight + 0.00001 ? pedestal : fixture
      part.push(...triangle)
    }
    if (!pedestal.length || !fixture.length) continue

    lamp.geometry = geometry.clone().setIndex(pedestal)
    const post = new Mesh(geometry.clone().setIndex(fixture), lamp.material)
    const pivot = new Group()
    pivot.position.y = pedestalHeight
    post.position.y = -pedestalHeight
    pivot.add(post)
    lamp.add(pivot)
    const worldToLamp = lamp.getWorldQuaternion(new Quaternion()).invert()
    pivots.push({ pivot, worldToLamp })
  }

  const viewAxis = new Vector3()
  const localAxis = new Vector3()
  let atRest = true
  return (elapsed, amount) => {
    if (amount === 0 && atRest) return
    atRest = amount === 0
    const phase = elapsed * beatsPerSecond
    const angle = 0.065 * Math.sin(Math.PI * phase) * amount
    // Swing across the view, regardless of which way each lamp faces.
    camera.getWorldDirection(viewAxis).setY(0).normalize()
    pivots.forEach(({ pivot, worldToLamp }) => {
      localAxis.copy(viewAxis).applyQuaternion(worldToLamp)
      pivot.quaternion.setFromAxisAngle(localAxis, angle)
    })
  }
}
