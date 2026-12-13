import {
  Color,
  DepthTexture,
  MathUtils,
  NearestFilter,
  NoBlending,
  ShaderMaterial,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const fragmentShader = /* glsl */ `
  uniform sampler2D sceneColor;
  uniform sampler2D sceneNormals;
  uniform sampler2D sceneDepth;
  uniform vec2 texel;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform vec3 ink;
  uniform float inkStrength;
  uniform float pixelRatio;
  varying vec2 vUv;

  #include <packing>

  float grainAt(vec2 cell) {
    vec3 hash = fract(vec3(cell.xyx) * 0.1031);
    hash += dot(hash, hash.yzx + 33.33);
    return fract((hash.x + hash.y) * hash.z);
  }

  float paperGrain(vec2 pixel) {
    float fine = grainAt(floor(pixel * 1.2));
    vec2 samplePoint = pixel / 2.8;
    vec2 cell = floor(samplePoint);
    vec2 blend = smoothstep(vec2(0.0), vec2(1.0), fract(samplePoint));
    float bottom = mix(grainAt(cell), grainAt(cell + vec2(1.0, 0.0)), blend.x);
    float top = mix(grainAt(cell + vec2(0.0, 1.0)), grainAt(cell + vec2(1.0)), blend.x);
    return 0.035 * (fine - 0.5) + 0.026 * (mix(bottom, top, blend.y) - 0.5);
  }

  // The head mask stays below the minimum coverage of one road-paint sample in 4x MSAA.
  const float roadPaintThreshold = 0.20;

  float surfaceEdge(vec4 center, vec4 before, vec4 after, vec3 depths, float viewDepth) {
    if (max(before.a, after.a) >= roadPaintThreshold) return 0.0;
    float turn = max(length(center.rgb - before.rgb), length(center.rgb - after.rgb));
    turn = max(turn, length(before.rgb - after.rgb));
    float crease = smoothstep(0.19, 0.32, turn);
    if (min(center.a, min(before.a, after.a)) >= 0.12) crease = 0.0;
    // Depth is linear in screen space on a plane. Comparing opposite samples rejects slanted planes.
    float bend = abs(depths.x + depths.z - 2.0 * depths.y);
    float gap = bend * viewDepth * viewDepth * (1.0 / cameraNear - 1.0 / cameraFar);
    float foreground = step(depths.y, max(depths.x, depths.z));
    return max(crease, foreground * smoothstep(0.06, 0.18, gap));
  }

  void main() {
    vec4 color = texture2D(sceneColor, vUv);
    if (color.a == 0.0) {
      gl_FragColor = vec4(0.0);
      return;
    }

    vec4 n = texture2D(sceneNormals, vUv);
    float edge = 0.0;
    if (n.a < roadPaintThreshold) {
      vec2 dx = vec2(texel.x, 0.0);
      vec2 dy = vec2(0.0, texel.y);
      float d = texture2D(sceneDepth, vUv).r;
      float z = -perspectiveDepthToViewZ(d, cameraNear, cameraFar);
      float horizontal = surfaceEdge(n, texture2D(sceneNormals, vUv - dx),
        texture2D(sceneNormals, vUv + dx),
        vec3(texture2D(sceneDepth, vUv - dx).r, d, texture2D(sceneDepth, vUv + dx).r), z);
      float vertical = surfaceEdge(n, texture2D(sceneNormals, vUv - dy),
        texture2D(sceneNormals, vUv + dy),
        vec3(texture2D(sceneDepth, vUv - dy).r, d, texture2D(sceneDepth, vUv + dy).r), z);
      edge = max(horizontal, vertical);
    }
    gl_FragColor = vec4(mix(color.rgb / color.a, ink, edge * inkStrength), color.a);

    #include <colorspace_fragment>
    float head = n.a < roadPaintThreshold ? clamp(n.a * 8.0, 0.0, 1.0) : 0.0;
    float paper = (1.0 - head) * paperGrain(gl_FragCoord.xy / pixelRatio);
    gl_FragColor.rgb = clamp(gl_FragColor.rgb + paper * (1.0 - 0.7 * edge), 0.0, 1.0);
    #include <premultiplied_alpha_fragment>
  }
`

export function createComicOutlines(renderer, camera) {
  // Color and normals share one depth test, so covered geometry cannot leave a stroke.
  const target = new WebGLRenderTarget(1, 1, {
    count: 2,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    samples: Math.min(renderer.capabilities.maxSamples, 4),
    depthTexture: new DepthTexture(1, 1, UnsignedIntType),
  })
  const grayInk = new Color('#262626')
  const colorInk = new Color('#26203e')
  const material = new ShaderMaterial({
    uniforms: {
      sceneColor: { value: target.textures[0] },
      sceneNormals: { value: target.textures[1] },
      sceneDepth: { value: target.depthTexture },
      texel: { value: new Vector2() },
      cameraNear: { value: camera.near },
      cameraFar: { value: camera.far },
      ink: { value: grayInk.clone() },
      inkStrength: { value: 0.74 },
      pixelRatio: { value: renderer.getPixelRatio() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    premultipliedAlpha: true,
  })
  const fullscreen = new FullScreenQuad(material)
  const size = new Vector2()

  return {
    resize() {
      renderer.getDrawingBufferSize(size)
      const ratio = renderer.getPixelRatio()
      const step = Math.max(1, Math.round(ratio * 1.20))
      material.uniforms.pixelRatio.value = ratio
      target.setSize(Math.max(1, size.x), Math.max(1, size.y))
      material.uniforms.texel.value.set(step / target.width, step / target.height)
    },
    render(scene, progress) {
      const impression = MathUtils.smoothstep(progress, 0.24, 0.85)
      material.uniforms.ink.value.lerpColors(grayInk, colorInk, impression)
      material.uniforms.inkStrength.value = MathUtils.lerp(0.74, 0.68, impression)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      fullscreen.render(renderer)
    },
  }
}
