import {
  ExtrudeGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
} from 'three'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'

const spinDuration = 0.62
export const funStartProgress = 0.53

function applyHoverSpin(mesh, spinTime, direction) {
  if (spinTime >= spinDuration) return
  const spin = MathUtils.smoothstep(spinTime, 0, spinDuration)
  mesh.rotateY(direction * spin * Math.PI * 2)
  mesh.position.y += 0.65 * Math.sin(spin * Math.PI)
}

const glyphFiles = import.meta.glob('./assets/title-glyphs/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default',
})
const loader = new SVGLoader()
const glyphGeometries = new Map(
  Object.entries(glyphFiles).map(([file, svg]) => {
    const name = file.split('/').pop().slice(0, -4)
    const shapes = loader.parse(svg).paths.flatMap((path) => path.toShapes())
    const geometry = new ExtrudeGeometry(shapes, {
      depth: name === 'spark' ? 0.55 : 1.7,
      bevelEnabled: true,
      bevelSize: 0.075,
      bevelThickness: 0.09,
      bevelSegments: 1,
    })
    // SVG coordinates point down. Flip the extrusion upright and center its pivot.
    return [name, geometry.rotateX(Math.PI).center()]
  }),
)

function makeGlyph(character, face, side) {
  const geometry = glyphGeometries.get(character)
  const mesh = new Mesh(geometry, [
    new MeshBasicMaterial({ color: face }),
    new MeshBasicMaterial({ color: side }),
  ])
  return { mesh, width: geometry.boundingBox.max.x - geometry.boundingBox.min.x }
}

function makeWord(text, faces, sides, gap) {
  const group = new Group()
  const letters = [...text].map((character, index) => makeGlyph(character, faces[index], sides[index]))
  const width = letters.reduce((total, letter) => total + letter.width, gap * (letters.length - 1))
  let x = -width / 2
  for (const letter of letters) {
    letter.x = x + letter.width / 2
    letter.lift = 0
    letter.velocity = 0
    letter.mesh.position.x = letter.x
    group.add(letter.mesh)
    x += letter.width + gap
  }
  return { group, letters }
}

export function createSceneTitle(title) {
  const stage = title.querySelector('.title-stage')
  const renderer = new WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  stage.append(renderer.domElement)

  const scene = new Scene()
  const camera = new OrthographicCamera(-27, 27, 9.5, -9.5, 0.1, 100)
  camera.position.z = 40
  const boring = makeWord('BORING', Array(6).fill('#efede5'), Array(6).fill('#a5a099'), 0.68)
  const fun = makeWord('FUN', ['#f77ba9', '#ffcf4d', '#fb7958'], ['#8b2f63', '#b66928', '#ad443e'], 0.88)
  const sparks = [
    makeGlyph('spark', '#ffcf4d', '#a96e24'),
    makeGlyph('spark', '#f45f9a', '#9c315f'),
  ].map((spark, index) => {
    const direction = index === 0 ? -1 : 1
    const { min, max } = spark.mesh.geometry.boundingBox
    return { ...spark, direction, x: direction * 19, y: direction * -2.1, height: max.y - min.y }
  })
  const spinningGlyphs = [...fun.letters, ...sparks]
  for (const glyph of spinningGlyphs) glyph.spinTime = spinDuration
  scene.add(boring.group, fun.group, ...sparks.map(({ mesh }) => mesh))
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let lastProgress
  let isFun = false
  let pointer
  let hoverMoving = false
  let hoveredGlyph

  stage.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return
    const bounds = stage.getBoundingClientRect()
    pointer = {
      x: MathUtils.lerp(camera.left, camera.right, (event.clientX - bounds.left) / bounds.width),
      y: MathUtils.lerp(camera.top, camera.bottom, (event.clientY - bounds.top) / bounds.height),
    }
  })
  stage.addEventListener('pointerleave', () => { pointer = undefined })
  stage.addEventListener('pointercancel', () => { pointer = undefined })

  function updateHover(progress, delta) {
    let activeWord
    let activeIndex = -1
    if (pointer && !reducedMotion.matches && (progress === 0 || progress === 1)) {
      const colorView = progress === 1
      activeWord = colorView ? fun : boring
      // Use the resting footprints so a moving letter can't slip out from under the pointer.
      if (Math.abs(pointer.y) < (colorView ? 6.3 : 5.3)) {
        activeIndex = activeWord.letters.findIndex(({ x, width }) =>
          Math.abs(pointer.x - x * (colorView ? 1.28 : 1)) < (width / 2) * (colorView ? 1.16 : 1) + 0.3)
      }
    }
    let glyph
    if (activeWord === fun) {
      glyph = fun.letters[activeIndex] ?? sparks.find(({ x, y, width, height }) =>
        Math.abs(pointer.x - x) < width / 2 + 0.3 &&
        Math.abs(pointer.y - y) < height / 2 + 0.3)
    }
    if (glyph && glyph !== hoveredGlyph && glyph.spinTime === spinDuration) glyph.spinTime = 0
    hoveredGlyph = glyph

    let changed = false
    for (const glyph of spinningGlyphs) {
      if (glyph.spinTime === spinDuration) continue
      glyph.spinTime = progress === 1 && !reducedMotion.matches
        ? Math.min(glyph.spinTime + delta, spinDuration)
        : spinDuration
      changed = true
    }

    if (activeWord !== boring) activeIndex = -1
    if (activeIndex < 0 && !hoverMoving) return changed

    hoverMoving = false
    // Underdamped spring with a short overshoot and frame-rate independent decay.
    const decay = Math.exp(-13 * delta)
    const cos = Math.cos(20 * delta)
    const sin = Math.sin(20 * delta)
    boring.letters.forEach((letter, index) => {
      const previousLift = letter.lift
      const distance = activeIndex >= 0 ? Math.abs(index - activeIndex) : Infinity
      const target = distance === 0 ? 0.48 : distance === 1 ? 0.09 : 0
      const displacement = letter.lift - target
      const wave = (letter.velocity + 13 * displacement) / 20
      const offset = displacement * cos + wave * sin
      letter.lift = target + decay * offset
      letter.velocity = decay * (20 * (wave * cos - displacement * sin) - 13 * offset)
      if (Math.abs(letter.lift - target) < 0.001 && Math.abs(letter.velocity) < 0.01) {
        letter.lift = target
        letter.velocity = 0
      }
      hoverMoving ||= letter.lift !== 0 || letter.velocity !== 0
      changed ||= letter.lift !== previousLift
    })
    return changed
  }

  function draw(progress) {
    const colorView = progress >= funStartProgress
    const pose = reducedMotion.matches ? Number(colorView) : progress
    boring.letters.forEach(({ mesh, x }, index) => {
      const direction = index % 2 === 0 ? 1 : -1
      const turn = MathUtils.smootherstep(pose, 0.26 + index * 0.018, 0.47 + index * 0.018)
      mesh.visible = turn < 1
      mesh.position.set(x, -turn * 3, turn * 1.2)
      mesh.rotation.set(-0.16 + turn * 0.36, -0.21 + direction * turn * 1.06, 0)
      mesh.scale.setScalar(1 - turn)
    })

    fun.letters.forEach(({ mesh, x, spinTime }, index) => {
      const direction = index === 1 ? -1 : 1
      const start = 0.43 + index * 0.046
      const flight = MathUtils.smoothstep(pose, start, start + 0.32)
      const reveal = MathUtils.smoothstep(pose, start, start + 0.12)
      const settle = MathUtils.smootherstep(pose, start + 0.15, start + 0.36)
      const rebound = Math.sin(settle * Math.PI * 3) * (1 - settle)
      const arc = Math.sin(flight * Math.PI)
      const tilt = [-0.16, 0.09, -0.08][index]
      mesh.visible = reveal > 0
      mesh.position.set(
        x * 1.28 + direction * (1 - flight) * 2.4,
        arc * 1.2 - (1 - settle) * 1.45 + rebound,
        5 * arc,
      )
      mesh.rotation.set(-0.19 + direction * (1 - flight) * 0.58, direction * (0.34 + (1 - flight) * Math.PI * 2), tilt)
      mesh.scale.setScalar(1.16 * reveal * (1 + rebound * 0.15))
      applyHoverSpin(mesh, spinTime, direction)
    })

    sparks.forEach((spark, index) => {
      const { mesh, direction, x, y } = spark
      const pop = MathUtils.smootherstep(pose, 0.59 + index * 0.05, 0.86 + index * 0.05)
      mesh.visible = pop > 0
      mesh.position.set(x - direction * (1 - pop) * 3.2, y, 2)
      mesh.rotation.set(0.13, direction * (1 - pop) * Math.PI, direction * 0.18)
      mesh.scale.setScalar(pop + Math.sin(pop * Math.PI) * 0.56)
      applyHoverSpin(mesh, spark.spinTime, direction)
    })

    boring.letters.forEach(({ mesh, lift }, index) => {
      const twist = index % 2 === 0 ? 1 : -1
      mesh.position.y += lift * 1.12
      mesh.position.z += lift * 1.8
      mesh.rotation.x -= lift * 0.21
      mesh.rotation.y += twist * lift * 0.29
      mesh.rotation.z -= twist * lift * 0.08
      mesh.scale.multiplyScalar(1 + lift * 0.065)
    })
    renderer.render(scene, camera)
  }

  function resize() {
    const { clientWidth, clientHeight } = stage
    if (!clientWidth || !clientHeight) return
    const height = 54 * clientHeight / clientWidth
    camera.top = height / 2
    camera.bottom = -height / 2
    camera.updateProjectionMatrix()
    renderer.setSize(clientWidth, clientHeight, false)
    draw(lastProgress ?? 0)
  }

  resize()
  new ResizeObserver(resize).observe(stage)
  reducedMotion.addEventListener('change', () => {
    for (const letter of boring.letters) letter.lift = letter.velocity = 0
    for (const glyph of spinningGlyphs) glyph.spinTime = spinDuration
    hoveredGlyph = undefined
    hoverMoving = false
    draw(lastProgress ?? 0)
  })
  title.classList.add('has-title-3d')

  return (progress, delta) => {
    const hoverChanged = updateHover(progress, delta)
    if (progress === lastProgress) {
      if (hoverChanged) draw(progress)
      return
    }
    lastProgress = progress
    const showsFun = progress >= funStartProgress
    if (showsFun !== isFun) {
      isFun = showsFun
      title.dataset.fun = showsFun
      title.setAttribute('aria-label', showsFun ? 'Life is fun' : 'Life is boring')
    }
    title.style.setProperty('--title-delay', `-${progress * 1000}ms`)
    draw(progress)
  }
}
