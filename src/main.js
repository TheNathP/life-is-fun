import {
  AnimationMixer,
  DirectionalLight,
  HemisphereLight,
  LoopOnce,
  MathUtils,
  PCFShadowMap,
  Scene,
  Timer,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createBuildingDance } from './buildings.js'
import { createCarDance } from './car-dance.js'
import { createCarHorn } from './car-horn.js'
import { createComicOutlines } from './comic-outlines.js'
import { createComicStyle } from './comic-style.js'
import { createDjMusic } from './dj-music.js'
import { createFigureDance } from './figure-dance.js'
import { createLampDance } from './lamp-dance.js'
import { createMusicNotes } from './music-notes.js'
import { createSceneTitle, funStartProgress } from './scene-title.js'
import { bindSceneClicks } from './scene-clicks.js'
import { createTreeDance } from './tree-dance.js'
import './style.css'

const app = document.querySelector('#app')
const viewport = document.querySelector('#viewport')
const status = document.querySelector('#status')
const title = document.querySelector('#scene-title')
const cameraHint = document.querySelector('#camera-hint')
const renderPixelBudget = 2_500_000
const musicStartProgress = 0.3

async function start() {
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}Final.glb`)
  const camera = gltf.scene.getObjectByProperty('isCamera', true)

  if (!camera) {
    status.textContent = 'Final.glb ne contient aucune caméra. Réexporte la scène avec npm run export:scene.'
    return
  }

  const scene = new Scene()
  scene.add(gltf.scene)
  const updateComicStyle = createComicStyle(gltf.scene, app)
  const updateBuildingDance = createBuildingDance(gltf.scene)
  const updateCarDance = createCarDance(gltf.scene)
  const updateLampDance = createLampDance(gltf.scene, camera)
  const updateTreeDance = createTreeDance(gltf.scene, camera)

  gltf.scene.traverse((mesh) => {
    if (!mesh.isMesh) return

    const ground = mesh.name === 'Base' || mesh.name.startsWith('Trottoir_') || mesh.name.startsWith('Route_')
    const roadPaint = mesh.material.name?.startsWith('Signalisation')
    mesh.castShadow = !ground && !roadPaint
    mesh.receiveShadow = ground || roadPaint || mesh.name.startsWith('Parterre_')
  })

  const sunlight = new DirectionalLight(0xffffff, 2)
  sunlight.position.set(-14.6, 34, 5.3)
  sunlight.castShadow = true
  const shadow = sunlight.shadow
  shadow.mapSize.set(2048, 2048)
  shadow.radius = 1.5
  shadow.bias = -0.00015
  shadow.normalBias = 0.02
  Object.assign(shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 12, far: 65 })
  shadow.camera.updateProjectionMatrix()
  scene.add(sunlight, new HemisphereLight(0xffffff, 0x888888, 1.5))

  const mixer = new AnimationMixer(gltf.scene)
  const cameraClips = ['Camera - to back', 'Camera - to front']
    .map((name) => gltf.animations.find((clip) => clip.name === name))
  for (const clip of gltf.animations) {
    if (!cameraClips.includes(clip)) mixer.clipAction(clip).play()
  }

  const cameraActions = cameraClips.filter(Boolean).map((clip) => {
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1)
    action.clampWhenFinished = true
    return action
  })
  let cameraAction = cameraActions[0]
  let progress = 0
  let notesPalette = 0
  const figureDance = createFigureDance(gltf.scene, scene, camera)
  const music = createDjMusic(import.meta.env.BASE_URL, () => {
    notesPalette = 1 - notesPalette
    if (progress >= funStartProgress) figureDance.spinDj()
  })

  if (cameraAction) {
    function playCameraAnimation() {
      if (cameraAction.isRunning()) return
      music.unlock()

      if (cameraActions.length === 1) {
        cameraAction.timeScale = cameraAction.time === 0 ? 1 : -1
        cameraAction.paused = false
        cameraAction.play()
        return
      }

      if (cameraAction.paused) {
        cameraAction.stop()
        cameraAction = cameraActions.find((action) => action !== cameraAction)
      }
      cameraAction.reset().play()
      mixer.update(0)
    }

    cameraHint.addEventListener('click', playCameraAnimation)
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.repeat || event.defaultPrevented) return
      if (event.target?.closest?.('input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"])')) return
      playCameraAnimation()
    })
  }
  mixer.update(0)

  const renderer = new WebGLRenderer({ alpha: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const outlines = createComicOutlines(renderer, camera)
  const updateTitle = createSceneTitle(title)
  const carHorn = createCarHorn(viewport, camera)
  const soundToggle = document.querySelector('#sound-toggle')
  let muted = false
  soundToggle.addEventListener('click', () => {
    muted = !muted
    music.setMuted(muted)
    carHorn.setMuted(muted)
    const label = muted ? 'Réactiver le son' : 'Couper le son'
    soundToggle.classList.toggle('is-muted', muted)
    soundToggle.setAttribute('aria-label', label)
    soundToggle.title = label
  })
  bindSceneClicks(gltf.scene, camera, renderer.domElement, {
    canPick: () => progress > musicStartProgress,
    onFigure(object) {
      return progress >= funStartProgress && figureDance.spinFigure(object)
    },
    onTerrace() {
      if (music.next()) music.unlock()
    },
    onCar(point, bodyMaterial) {
      if (progress < funStartProgress) return
      if (!muted) music.duckForHorn()
      carHorn.trigger(point, bodyMaterial, progress)
    },
  })
  const updateMusicNotes = createMusicNotes(gltf.scene, scene, camera)
  renderer.domElement.setAttribute('aria-label', 'Scène animée de Blender')
  cameraHint.hidden = !cameraAction
  viewport.style.setProperty('--camera-aspect', camera.aspect)
  viewport.append(renderer.domElement)
  let renderWidth = 0
  let renderHeight = 0
  function resize() {
    const width = viewport.clientWidth
    const height = viewport.clientHeight
    if (width === 0 || height === 0) return
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2,
      Math.sqrt(renderPixelBudget / (width * height)),
      renderer.capabilities.maxTextureSize / Math.max(width, height))
    if (width === renderWidth && height === renderHeight && pixelRatio === renderer.getPixelRatio()) return
    renderWidth = width
    renderHeight = height
    renderer.setDrawingBufferSize(width, height, pixelRatio)
    outlines.resize()
  }
  resize()
  new ResizeObserver(resize).observe(viewport)
  window.addEventListener('resize', resize)

  const timer = new Timer()
  timer.connect(document)
  let danceStartedAt
  renderer.setAnimationLoop((time) => {
    timer.update(time)
    const delta = timer.getDelta()
    mixer.update(delta)
    const timeProgress = cameraAction ? cameraAction.time / cameraAction.getClip().duration : 0
    const reverseClip = cameraActions.length > 1 && cameraAction === cameraActions[1]
    progress = reverseClip ? 1 - timeProgress : timeProgress
    updateTitle(progress, delta)
    const elapsed = timer.getElapsed()
    const danceAmount = MathUtils.smoothstep(progress, 0.5, 0.58)
    const returningToBoring = reverseClip || cameraAction?.timeScale < 0
    music.setPlaying(progress > (returningToBoring ? 0.5 : musicStartProgress))
    danceStartedAt = danceAmount > 0 ? (danceStartedAt ?? elapsed) : undefined
    const danceTime = elapsed - (danceStartedAt ?? elapsed)
    const sway = updateBuildingDance(danceTime, danceAmount)
    updateLampDance(danceTime, danceAmount)
    updateComicStyle(progress)
    updateCarDance(danceTime, danceAmount)
    figureDance.update(danceTime, danceAmount, delta, progress >= funStartProgress)
    updateMusicNotes(danceTime, danceAmount, notesPalette)
    updateTreeDance(sway)
    carHorn.update()
    outlines.render(scene, progress)
  })
  soundToggle.hidden = false
  status.hidden = true
}

start().catch((error) => {
  console.error(error)
  status.textContent = 'Impossible d’afficher la scène 3D.'
})
