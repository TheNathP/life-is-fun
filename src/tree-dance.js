import { Group, Vector3 } from 'three'

const rightFirst = new Set(['Arbre_01', 'Arbre_03', 'Arbre_05'])

export function createTreeDance(scene, camera) {
  const pivots = scene.children
    .filter((tree) => tree.isMesh && tree.name.startsWith('Arbre_'))
    .map((tree) => {
      const pivot = new Group()
      pivot.position.copy(tree.position)
      pivot.matrixAutoUpdate = false
      tree.position.set(0, 0, 0)
      pivot.add(tree)
      scene.add(pivot)
      return { pivot, direction: rightFirst.has(tree.name) ? 1 : -1 }
    })
  const forward = new Vector3()
  const right = new Vector3()
  let atRest = false

  return (sway) => {
    if (sway === 0 && atRest) return
    atRest = sway === 0
    camera.getWorldDirection(forward)
    right.set(-forward.z, 0, forward.x).normalize()
    const lean = 0.13 * sway
    const twist = 0.15 * sway
    const cos = Math.cos(twist)
    const sin = Math.sin(twist)

    for (const { pivot, direction } of pivots) {
      const { x, y, z } = pivot.position
      const sideLean = lean * direction
      const sideTwist = sin * direction
      // The lateral offset grows with height, keeping the trunk planted.
      pivot.matrix.set(
        cos,        right.x * sideLean, sideTwist, x,
        0,          1,                  0,         y,
        -sideTwist, right.z * sideLean, cos,       z,
        0,          0,                  0,         1,
      )
      pivot.matrixWorldNeedsUpdate = true
    }
  }
}
