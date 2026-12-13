import { Box3, DoubleSide, MathUtils, Mesh, MeshBasicMaterial, ShapeGeometry, Vector3 } from 'three'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'
import note01 from './assets/notes/note-01.svg?raw'
import note02 from './assets/notes/note-02.svg?raw'
import note03 from './assets/notes/note-03.svg?raw'
import note04 from './assets/notes/note-04.svg?raw'
import { greenFacade, redFacade } from './comic-style.js'
import { speakerBouncesPerSecond } from './figure-dance.js'

const lifetime = 1.14
const palettes = [
  ['#ffda57', '#ff85b4'],
  [redFacade, greenFacade],
]

export function createMusicNotes(model, scene, camera) {
  const speakers = []
  model.traverse((object) => {
    if (/^DJ_-_Enceinte_\d+$/.test(object.name)) speakers.push(object)
  })
  if (speakers.length === 0) return () => {}

  const emitters = speakers.map((speaker) => {
    const bounds = new Box3().setFromBufferAttribute(speaker.geometry.getAttribute('position'))
    const origin = bounds.getCenter(new Vector3())
    origin.y = bounds.max.y
    origin.z = bounds.min.z - 0.26
    return { speaker, origin }
  })
  const loader = new SVGLoader()
  const geometries = [note01, note02, note03, note04].map((svg) => {
    // The SVG supplies the silhouette, while the mesh material supplies the palette.
    const shapes = loader.parse(svg.replace('currentColor', '#000')).paths.flatMap((path) => path.toShapes())
    const geometry = new ShapeGeometry(shapes, 12).center()
    const height = geometry.boundingBox.max.y - geometry.boundingBox.min.y
    return geometry.scale(1 / height, -1 / height, 1)
  })
  const materials = palettes[0].map((color) => {
    const material = new MeshBasicMaterial({ color, side: DoubleSide })
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = 'layout(location = 1) out vec4 outlineNormalAttachment;\n' +
        shader.fragmentShader.replace('#include <opaque_fragment>', `
          #include <opaque_fragment>
          outlineNormalAttachment = vec4(0.5, 0.5, 1.0, 0.0);
        `)
    }
    return material
  })
  const pool = Array.from({ length: 5 }, () => {
    const mesh = new Mesh(geometries[0], materials[0])
    mesh.visible = false
    scene.add(mesh)
    return { mesh, birth: 0, origin: new Vector3(), direction: 1 }
  })
  let lastBeat = -1
  let nextNote = 0
  let currentPalette = 0

  return (time, amount, palette) => {
    if (palette !== currentPalette) {
      currentPalette = palette
      materials.forEach((material, index) => material.color.set(palettes[palette][index]))
    }
    if (amount === 0) {
      if (lastBeat === -1) return
      lastBeat = -1
      for (const { mesh } of pool) mesh.visible = false
      return
    }

    for (const note of pool) {
      if (time - note.birth >= lifetime) note.mesh.visible = false
    }

    // The speakers reach the top of their bounce a quarter of the way through each beat.
    const beat = Math.floor(time * speakerBouncesPerSecond - 0.25)
    if (beat > lastBeat) {
      lastBeat = beat
      const note = pool.find(({ mesh }) => !mesh.visible)
      if (note) {
        const side = beat % emitters.length
        const { speaker, origin } = emitters[side]
        note.birth = time
        note.direction = side === 0 ? -1 : 1
        speaker.localToWorld(note.origin.copy(origin))
        note.mesh.geometry = geometries[nextNote % geometries.length]
        note.mesh.material = materials[nextNote % materials.length]
        note.mesh.visible = true
        nextNote += 1
      }
    }

    for (const { mesh, birth, origin, direction } of pool) {
      if (!mesh.visible) continue
      const age = (time - birth) / lifetime
      const rise = 1 - (1 - age) ** 1.5
      const sway = Math.sin(age * Math.PI * 3)
      mesh.position.copy(origin)
      mesh.position.x += direction * (0.8 * age + 0.24 * sway)
      mesh.position.y += rise * 2.05
      mesh.position.z -= age * 1.15
      mesh.quaternion.copy(camera.quaternion)
      mesh.rotateZ(direction * (0.14 + 0.24 * sway))
      const size = MathUtils.smoothstep(age, 0, 0.15) * (1 - MathUtils.smoothstep(age, 0.62, 1))
      mesh.scale.setScalar(0.78 * size * amount)
    }
  }
}
