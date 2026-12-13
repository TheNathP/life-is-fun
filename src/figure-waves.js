import { Box3, DoubleSide, Group, MathUtils, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'
import waveSvg from './assets/onde.svg?raw'
import { figureInk } from './comic-style.js'

const arcLayout = [
  { x: 0, y: 0.83, rotation: 45 },
  { x: -0.63, y: -0.22, rotation: 165 },
  { x: 0.63, y: -0.22, rotation: -75 },
]

export function createFigureWaves(scene, camera) {
  const { paths: [path] } = new SVGLoader().parse(waveSvg.replace('currentColor', '#000'))
  const geometry = SVGLoader.pointsToStroke(path.subPaths[0].getPoints(24), path.userData.style).center()
  const width = geometry.boundingBox.max.x - geometry.boundingBox.min.x
  geometry.scale(1 / width, -1 / width, 1)

  const materials = new Map()
  const bounds = new Box3()
  const towardCamera = new Vector3()

  return (figure) => {
    const coat = figure.getObjectByName(`${figure.name}_-_Manteau`)
    const color = coat ? figureInk(coat.material) : '#ffe5ae'
    if (!materials.has(color)) {
      const material = new MeshBasicMaterial({ color, side: DoubleSide })
      material.onBeforeCompile = (shader) => {
        shader.fragmentShader = 'layout(location = 1) out vec4 outlineNormalAttachment;\n' +
          shader.fragmentShader.replace('#include <opaque_fragment>', `
            #include <opaque_fragment>
            outlineNormalAttachment = vec4(0.5, 0.5, 1.0, 0.0);
          `)
      }
      materials.set(color, material)
    }

    const height = bounds.setFromObject(figure).getSize(towardCamera).y
    const head = figure.getObjectByName(`${figure.name}_-_Tête`)
    const anchor = head ?? figure
    const headCenter = new Vector3()
    let headWidth = height * 0.35
    if (head) {
      bounds.setFromObject(head)
      bounds.getCenter(headCenter)
      headWidth = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z)
      head.worldToLocal(headCenter)
    } else {
      figure.getWorldPosition(headCenter)
      headCenter.y += height * 0.88
      figure.worldToLocal(headCenter)
    }
    const group = new Group()
    const arcs = arcLayout.map(({ rotation }) => {
      const arc = new Mesh(geometry, materials.get(color))
      arc.rotation.z = MathUtils.degToRad(rotation)
      group.add(arc)
      return arc
    })
    group.visible = false
    scene.add(group)

    return (time) => {
      const age = time === undefined ? 1 : Math.min((time % 1.12) / 0.79, 1)
      const pop = MathUtils.smoothstep(age, 0, 0.15) * (1 - MathUtils.smoothstep(age, 0.72, 1))
      group.visible = pop > 0
      if (!group.visible) return

      anchor.localToWorld(group.position.copy(headCenter))
      camera.getWorldQuaternion(group.quaternion)
      group.position.add(towardCamera.set(0, 0, height * 0.24).applyQuaternion(group.quaternion))
      group.rotateZ(MathUtils.degToRad(MathUtils.lerp(-6, 6, age)))

      group.scale.setScalar(headWidth)
      const spread = MathUtils.lerp(0.75, 1.23, age)
      arcs.forEach((arc, index) => {
        const { x, y } = arcLayout[index]
        arc.position.set(x * spread, y * spread, 0)
        arc.scale.setScalar(0.70 * pop)
      })
    }
  }
}
