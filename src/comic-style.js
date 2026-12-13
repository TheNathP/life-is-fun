import { Box3, Color, MathUtils, Vector3, Vector4 } from 'three'
import { buildingFor, wallBuildings } from './buildings.js'

export const redFacade = '#ff674e'
export const greenFacade = '#29cfad'

// Each building has a wall, an accent and a roof ink.
const buildings = [
  [redFacade, '#ffcc51', '#ff8b67'],
  ['#9974f2', '#ffac6e', '#ba92ff'],
  ['#ffd044', '#7b6de8', '#ffe267'],
  ['#5384ee', '#ff9988', '#76b4fa'],
  [greenFacade, '#f282b1', '#69e1bd'],
  ['#f66ea9', '#53b8e3', '#ff9bc4'],
]

// Blender supplies the gray base. These inks are revealed in view B.
const carPaint = {
  'Voiture 1': '#89e740',
  'Voiture - Rouge': '#c74b3f',
  'Voiture - Bleu': '#3678bb',
  'Voiture - Jaune': '#dea727',
  'Voiture - Orange': '#ff6b00',
}

export function carInk(material) {
  return carPaint[material.name] ?? material.color
}

const figureInks = {
  Turquoise: '#2db9aa',
  Moutarde: '#ffe055',
  Prune: '#844bb3',
  Corail: '#ff795f',
  Bleu: '#4f9add',
  Ivoire: '#ffe5ae',
  Ocre: '#dc995a',
  Terre: '#a96748',
  Encre: '#473b60',
}

export function figureInk(material) {
  return figureInks[material.name.slice('Figurine - '.length)] ?? material.color
}

const djInks = {
  Fond: '#405688',
  Sol: '#8bb6fb',
  'Garde-corps': '#ffbd77',
  Cabine: '#8663d2',
  Enceintes: '#4c3a69',
  Vinyle: '#201b34',
  Détails: '#ffdc73',
}

const surface = { plain: 0, wall: 1, foliage: 2, planter: 3 }
const stone = '#e8b47b'

function inksFor(name, material) {
  if (material.name === 'Route') return { fill: '#667aa6', kind: surface.plain }
  if (material.name.startsWith('Figurine - ')) {
    return { fill: figureInk(material), kind: surface.plain }
  }
  if (material.name.startsWith('Terrasse DJ - ')) {
    return { fill: djInks[material.name.slice('Terrasse DJ - '.length)] ?? material.color, kind: surface.plain }
  }

  const roofOrGutter = material.name.match(/^(Toit|Gouttière) B([1-6])$/)
  if (roofOrGutter) {
    const [, role, index] = roofOrGutter
    const [, accent, roof] = buildings[Number(index) - 1]
    return { fill: role === 'Toit' ? roof : accent, kind: surface.plain }
  }

  const building = buildingFor(name)

  if (building) {
    const [wall, accent] = buildings[building - 1]
    if (wallBuildings[name]) return { fill: wall, accent, kind: surface.wall }
    return { fill: accent, kind: surface.plain }
  }

  if (name.startsWith('Muret_')) return { fill: stone, kind: surface.plain }
  if (name.startsWith('Parterre_')) return { fill: stone, accent: '#a3cf75', kind: surface.planter }
  if (material.name === 'Banc - Bois') return { fill: '#cf8747', kind: surface.plain }
  if (material.name === 'Banc - Métal') return { fill: '#365c59', kind: surface.plain }
  if (name.startsWith('Arbre_')) return { fill: '#4bce83', accent: '#a27066', kind: surface.foliage }
  if (name === 'Trottoir_2') return { fill: '#b8de85', kind: surface.plain }
  if (name.startsWith('Trottoir_')) return { fill: '#f9dfb9', kind: surface.plain }
  if (material.name.startsWith('Signalisation')) {
    return { fill: '#fff1be', kind: surface.plain }
  }
  if (name.startsWith('Panneau_')) return { fill: '#d95660', kind: surface.plain }
  if (material.name.startsWith('Voiture') || ['Vitre', 'Roues'].includes(material.name)) {
    return { fill: carInk(material), kind: surface.plain }
  }
  return { fill: name === 'Base' ? '#afa5ce' : '#8c83a5', kind: surface.plain }
}

const fragmentHeader = /* glsl */ `
  uniform float comicProgress;
  uniform vec3 comicFill;
  uniform vec3 comicAccent;
  uniform vec3 comicMin;
  uniform vec3 comicMax;
  uniform int comicSurface;
  uniform float roadPaint;
  uniform float figureHead;
  varying vec3 comicPosition;
  varying vec3 comicNormal;
  varying float comicRestY;
  layout(location = 1) out vec4 outlineNormalAttachment;

  vec2 inkPlane( vec3 p, vec3 normal ) {
    vec3 n = abs( normal );
    if ( n.y > max( n.x, n.z ) ) return p.xz;
    return n.x > n.z ? p.zy : p.xy;
  }

  // The window panes sit 15 cm inside the outside wall.
  bool isWindow( vec3 p, vec3 n ) {
    vec2 exterior = mix( comicMin.xz, comicMax.xz, step( vec2( 0.0 ), n.xz ) );
    vec2 recess = abs( abs( p.xz - exterior ) - 0.15 );
    return p.y > 2.48 && (
      ( abs( n.x ) > 0.998 && recess.x < 0.004 ) ||
      ( abs( n.z ) > 0.998 && recess.y < 0.004 )
    );
  }

  float grainAt( vec2 cell ) {
    return fract( sin( dot( cell, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
  }

  float edgeGrain( vec2 point ) {
    vec2 cell = floor( point );
    vec2 t = fract( point );
    t = t * t * ( 3.0 - 2.0 * t );
    float lower = mix( grainAt( cell ), grainAt( cell + vec2( 1.0, 0.0 ) ), t.x );
    float upper = mix( grainAt( cell + vec2( 0.0, 1.0 ) ),
                       grainAt( cell + vec2( 1.0, 1.0 ) ), t.x );
    return mix( lower, upper, t.y ) - 0.5;
  }

`

const fragmentColor = /* glsl */ `
  vec3 p = comicPosition;
  vec3 n = normalize( comicNormal );
  vec3 wallPosition = vec3( p.x, comicRestY, p.z );
  bool windowPane = comicSurface == ${surface.wall} && isWindow( wallPosition, n );
  bool tree = comicSurface == ${surface.foliage};
  bool planterSoil = comicSurface == ${surface.planter}
    && n.y > 0.9 && p.y < mix( comicMin.y, comicMax.y, 0.5 );

  vec3 sketchFill = diffuseColor.rgb;
  vec3 fill = comicFill;
  if ( windowPane ) {
    vec2 drawUV = inkPlane( wallPosition, n );
    float diagonal = abs( fract( ( drawUV.x + drawUV.y * 1.45 ) * 0.82 ) - 0.5 );
    float reflection = 1.0 - smoothstep( 0.12, 0.20, diagonal );
    sketchFill = vec3( mix( 0.12, 0.57, reflection * 0.65 ) );
    fill = mix( vec3( 0.028, 0.074, 0.17 ), vec3( 0.34, 0.69, 0.90 ), reflection * 0.7 );
  } else if ( tree && p.y < mix( comicMin.y, comicMax.y, 0.46 ) ) {
    sketchFill *= 0.51;
    fill = comicAccent;
  } else if ( planterSoil ) {
    fill = comicAccent;
  }

  // Follow the same light as the shadow map, with smooth changes between ink bands.
  float light = 0.0;
  #if NUM_DIR_LIGHTS > 0
    vec3 lightDirection = transformNormalByInverseViewMatrix( directionalLights[0].direction, viewMatrix );
    light = dot( n, lightDirection );
  #endif
  float softness = tree ? 0.15 : 0.05;
  float midtone = smoothstep( -0.15 - softness, -0.15 + softness, light );
  float highlight = smoothstep( 0.45 - softness, 0.45 + softness, light );
  vec3 sketchColor = sketchFill * ( 0.45 + 0.25 * midtone + 0.30 * highlight );
  float shade = 0.64 + 0.16 * midtone + 0.20 * highlight;
  float headLight = smoothstep( -0.75, 0.95, light );
  sketchColor = mix( sketchColor, sketchFill * mix( 0.56, 1.0, headLight ), figureHead );
  shade = mix( shade, mix( 0.71, 1.0, headLight ), figureHead );
  vec3 printColor = fill * shade + vec3( 0.015, 0.012, 0.04 ) * ( 1.0 - shade );
  float shadow = 1.0;
  if ( abs( n.y ) >= 0.8 ) shadow = getShadowMask();
  sketchColor *= mix( 0.67, 1.0, shadow );
  printColor *= mix( vec3( 0.60, 0.67, 0.77 ), vec3( 1.0 ), shadow );

  // The ink travels across the street, then reaches the upper floors and roofs.
  float across = clamp( 0.5 + dot( p.xz, vec2( 0.82, -0.56 ) ) / 38.0, 0.0, 1.0 );
  float height = clamp( p.y / 8.0, 0.0, 1.0 );
  float edge = 0.21 + across * 0.52 + height * 0.12;
  if ( comicProgress > 0.0 && comicProgress < 1.0 ) {
    // Sample along the wavefront and up the buildings so the irregular edge sticks to the city.
    vec2 along = vec2( dot( p.xz, vec2( 0.56, 0.82 ) ), p.y * 0.82 );
    vec2 fibers = along * 4.7 + vec2( 19.0, 8.0 );
    float fineDetail = 1.0 - smoothstep( 0.35, 0.85, length( fwidth( fibers ) ) );
    edge += 0.076 * edgeGrain( along * 0.36 );
    edge += 0.026 * edgeGrain( along * 1.62 + vec2( 6.0, 12.0 ) );
    edge += 0.008 * edgeGrain( fibers ) * fineDetail;
  }
  float amount = smoothstep( edge - 0.045, edge + 0.045, comicProgress );
  outgoingLight = mix( sketchColor, printColor, amount );
  float inkFront = 1.0 - smoothstep( 0.006, 0.024, abs( comicProgress - edge ) );
  outgoingLight = mix( outgoingLight, vec3( 1.0, 0.88, 0.64 ), inkFront * 0.25 );
`

export function createComicStyle(root, background) {
  const progress = { value: 0 }
  const unusedBounds = new Box3(new Vector3(), new Vector3())
  const unusedRestHeight = new Vector4()
  root.updateMatrixWorld(true)
  root.traverse((mesh) => {
    if (!mesh.isMesh || Array.isArray(mesh.material)) return

    const source = mesh.material
    const palette = inksFor(mesh.name, source)
    const bounds = palette.kind === surface.plain ? unusedBounds : new Box3().setFromObject(mesh)
    const matrix = mesh.matrixWorld.elements
    const restHeight = palette.kind === surface.wall
      ? new Vector4(matrix[1], matrix[5], matrix[9], matrix[13])
      : unusedRestHeight
    const material = source.clone()
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        comicProgress: progress,
        comicFill: { value: new Color(palette.fill) },
        comicAccent: { value: new Color(palette.accent ?? palette.fill) },
        comicMin: { value: bounds.min },
        comicMax: { value: bounds.max },
        comicSurface: { value: palette.kind },
        comicRestHeight: { value: restHeight },
        roadPaint: { value: source.name.startsWith('Signalisation') ? 1 : 0 },
        figureHead: { value: /^(Figurine_\d+|DJ)_-_Tête$/.test(mesh.name) ? 1 : 0 },
      })
      shader.vertexShader = /* glsl */ `
        uniform vec4 comicRestHeight;
        varying vec3 comicPosition;
        varying vec3 comicNormal;
        varying float comicRestY;
      ` + shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `
        #include <project_vertex>
        comicPosition = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        comicNormal = transformNormalByInverseViewMatrix( transformedNormal, viewMatrix );
        comicRestY = dot( comicRestHeight, vec4( transformed, 1.0 ) );
      `)
      shader.fragmentShader = fragmentHeader + shader.fragmentShader
        .replace(
          '#include <shadowmap_pars_fragment>',
          '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>',
        )
        .replace('#include <opaque_fragment>', fragmentColor + /* glsl */ `
          #include <opaque_fragment>
          outlineNormalAttachment = vec4(normal * 0.5 + 0.5, max(roadPaint, figureHead * 0.125));
        `)
    }
    mesh.material = material
  })

  let sky = 0
  return (value) => {
    if (progress.value === value) return
    progress.value = value
    const nextSky = MathUtils.smoothstep(value, 0.19, 0.85)
    if (sky === nextSky) return
    sky = nextSky
    background.style.setProperty('--comic-sky', sky)
  }
}
