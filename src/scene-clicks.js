import { Raycaster, Vector2 } from 'three'

export function bindSceneClicks(model, camera, canvas, { canPick, onFigure, onTerrace, onCar }) {
  const ray = new Raycaster()
  const pointer = new Vector2()
  const intersections = []
  const terrace = model.getObjectByName('B4_-_Terrasse_DJ')

  canvas.addEventListener('click', (event) => {
    if (!canPick()) return
    const bounds = canvas.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    pointer.set(
      2 * (event.clientX - bounds.left) / bounds.width - 1,
      1 - 2 * (event.clientY - bounds.top) / bounds.height,
    )
    ray.setFromCamera(pointer, camera)

    // The nearest surface wins so a wall or car can occlude a character.
    const [hit] = ray.intersectObject(model, true, intersections)
    intersections.length = 0
    if (!hit) return
    for (let node = hit.object; node; node = node.parent) {
      if (node === terrace) {
        onTerrace()
        return
      }
      const car = node.name.match(/^Voiture_(\d+)_-_/)
      if (car) {
        const body = node.parent.children.find((part) => part.name === `Voiture_${car[1]}_-_Carrosserie`)
        if (body) onCar(hit.point, body.material)
        return
      }
      if (onFigure(node)) return
    }
  })
}
