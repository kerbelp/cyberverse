import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, DoubleSide, ShaderMaterial, Vector3,
} from 'three'
import type { Group } from 'three'
import type { Visual } from '@atlas/graph'
import { orbitOffset, random, seed, type Point } from './layout.ts'

const particleVert = `
  attribute vec3 tint;
  attribute float size;
  attribute float strength;
  uniform float pixelScale;
  uniform float sizeScale;
  uniform float movement;
  varying vec3 vColor;
  varying float vWeight;
  varying float vSize;
  void main() {
    vColor = tint;
    vWeight = strength * (1.0 + movement * 0.75);
    vec4 eye = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * eye;
    float ideal = size * pixelScale * sizeScale / max(0.1, -eye.z);
    vSize = min(ideal, 1.0);
    gl_PointSize = clamp(ideal * (1.0 + 1.4 * movement), 1.0, 110.0);
  }
`
const particleFrag = `
  varying vec3 vColor;
  varying float vWeight;
  varying float vSize;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float alpha = exp(-5.0*r*r) * (1.0 - smoothstep(0.65, 1.0, r)) * vWeight;
    gl_FragColor = vec4(vColor, alpha * vSize);
  }
`

function Particles({ geometry, scale = 1, respondToFlight = false }: {
  geometry: BufferGeometry; scale?: number; respondToFlight?: boolean;
}) {
  const gl = useThree(state => state.gl)
  const height = useThree(state => state.size.height)
  const last = useMemo(() => new Vector3(), [])
  const material = useMemo(() => new ShaderMaterial({
    vertexShader: particleVert,
    fragmentShader: particleFrag,
    uniforms: { pixelScale: { value: 1 }, sizeScale: { value: 1 }, movement: { value: 0 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
  }), [])
  useFrame(({ camera }, delta) => {
    if (respondToFlight) {
      const speed = last.lengthSq() ? camera.position.distanceTo(last) / Math.max(delta, 0.001) : 0
      const movement = Math.min(speed * 0.017, 1)
      material.uniforms.movement.value += (movement - material.uniforms.movement.value) * 0.12
      last.copy(camera.position)
    } else {
      material.uniforms.movement.value = 0
    }
    material.uniforms.pixelScale.value = height * gl.getPixelRatio()
    material.uniforms.sizeScale.value = scale
  })
  useEffect(() => () => material.dispose(), [material])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <points geometry={geometry} material={material} />
}

function pointGeometry(positions: number[], colors: number[], sizes: number[], weights: number[]) {
  return new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
    .setAttribute('tint', new BufferAttribute(new Float32Array(colors), 3))
    .setAttribute('size', new BufferAttribute(new Float32Array(sizes), 1))
    .setAttribute('strength', new BufferAttribute(new Float32Array(weights), 1))
}

export function DeepField({ motion }: { motion: boolean }) {
  const field = useMemo(() => {
    const rand = random('atlas-deep-field')
    const positions: number[] = [], colors: number[] = [], sizes: number[] = [], weights: number[] = []
    for (let index = 0; index < 10600; index++) {
      const azimuth = rand() * Math.PI * 2
      const z = rand() * 2 - 1
      const distance = 135 + rand() * 540
      const radial = Math.sqrt(1 - z * z) * distance
      positions.push(Math.cos(azimuth) * radial, Math.sin(azimuth) * radial, z * distance)
      const temperature = rand()
      colors.push(0.5 + temperature * 0.38, 0.62 + temperature * 0.24, 0.98 - temperature * 0.22)
      sizes.push(0.2 + rand() ** 4 * 1.4)
      weights.push(0.16 + rand() ** 2 * 0.57)
    }
    return pointGeometry(positions, colors, sizes, weights)
  }, [])
  return <Particles geometry={field} respondToFlight={motion} />
}

const surfaceVert = `
  varying vec3 surface;
  varying vec3 normalEye;
  varying vec3 viewDirection;
  void main() {
    surface = position;
    normalEye = normalize(normalMatrix * normal);
    vec4 p = modelViewMatrix * vec4(position, 1.);
    viewDirection = -p.xyz;
    gl_Position = projectionMatrix * p;
  }
`
const surfaceFrag = `
  uniform vec3 hue;
  uniform float offset;
  uniform float star;
  uniform float focused;
  varying vec3 surface;
  varying vec3 normalEye;
  varying vec3 viewDirection;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i=floor(p), f=fract(p);
    f=f*f*(3.0-2.0*f);
    return mix(
      mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
  }
  void main() {
    vec3 p = normalize(surface);
    float terrain = noise(p * 4.0 + vec3(offset)) * .54 + noise(p * 9.0) * .28
      + noise(p * 27.0) * .12 + noise(p * 61.0) * .06;
    vec3 normal = normalize(normalEye);
    vec3 observer = normalize(viewDirection);
    vec3 light = normalize(vec3(-.73,.46,.50));
    float facing = clamp(dot(normal, observer), 0.0, 1.0);
    float illumination = smoothstep(-.09,.85,dot(normal, light));
    float rim = pow(1.0 - facing, 2.7);
    float striation = .5 + .5 * sin(p.y * 32.0 + terrain * 19.0);
    vec3 basalt = vec3(.009,.012,.023);
    vec3 mineral = mix(basalt, hue * .84, smoothstep(.28,.72,terrain));
    vec3 ocean = mix(basalt, hue * .32, .52);
    vec3 surfaceColor = mix(ocean, mineral, smoothstep(.37,.43,terrain));
    float clouds = smoothstep(.61,.77, noise(p * 7.0 + terrain * 3.0 + striation * .32));
    vec3 planet = (surfaceColor + clouds * .12) * (.11 + .98 * illumination)
      + hue * rim * (.13 + .56 * illumination + .20 * focused);
    vec3 solar = mix(hue * 1.22, vec3(1.0,.92,.77), smoothstep(.25,.81,terrain));
    solar *= (.89 + 1.12 * pow(facing,.7)) * (1.0 + focused * .13);
    gl_FragColor = vec4(mix(planet, solar, star), 1.0);
    #include <colorspace_fragment>
  }
`
const atmosphereFrag = `
  uniform vec3 hue;
  uniform float focused;
  varying vec3 normalEye;
  varying vec3 viewDirection;
  void main() {
    vec3 N = normalize(normalEye);
    vec3 V = normalize(viewDirection);
    vec3 light = normalize(vec3(-.73,.46,.50));
    float limb = pow(1.0 - abs(dot(N,V)), 3.4);
    float day = smoothstep(-.45,.61, dot(N,light));
    gl_FragColor = vec4(hue, limb * (.08 + .7*day) * (.53 + .31*focused));
    #include <colorspace_fragment>
  }
`
const glowFrag = `
  uniform vec3 hue;
  uniform float power;
  varying vec2 uvCoord;
  void main() {
    vec2 p = uvCoord * 2.0 - 1.0;
    float r = length(p);
    float halo = exp(-6.8*r) * (1.0 - smoothstep(.5,1.0,r));
    float rays = exp(-abs(p.x)*119.0-abs(p.y)*5.3) + exp(-abs(p.y)*122.0-abs(p.x)*4.6);
    gl_FragColor = vec4(hue, (halo*.44+rays*.095)*power);
    #include <colorspace_fragment>
  }
`
const glowVert = `
  varying vec2 uvCoord;
  void main() {
    uvCoord=uv;
    vec4 mv = modelViewMatrix * vec4(0.,0.,0.,1.);
    mv.xy += position.xy * length(modelMatrix[0].xyz);
    gl_Position = projectionMatrix * mv;
  }
`

function Halo({ color, size, power }: { color: string; size: number; power: number }) {
  const uniforms = useMemo(() => ({ hue: { value: new Color(color) }, power: { value: power } }), [color, power])
  return <mesh scale={size} renderOrder={1}>
    <planeGeometry args={[2, 2]} />
    <shaderMaterial uniforms={uniforms} vertexShader={glowVert} fragmentShader={glowFrag}
      transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
  </mesh>
}

function Galaxy({ id, color, motion, focused }: { id: string; color: string; motion: boolean; focused: boolean }) {
  const group = useRef<Group>(null)
  const geometry = useMemo(() => {
    const rand = random(id)
    const palette = new Color(color).convertLinearToSRGB()
    const positions: number[] = [], colors: number[] = [], sizes: number[] = [], weights: number[] = []
    const arms = 2 + Math.floor(rand() * 3)
    for (let index = 0; index < 3080; index++) {
      const dust = index < 850
      const radius = 0.08 + rand() ** 1.7 * 6.6
      const theta = (index % arms) / arms * Math.PI * 2 + radius * 0.94 + (rand() - 0.5) * (dust ? 1.7 : 0.56)
      positions.push(Math.cos(theta) * radius, Math.sin(theta) * radius, (rand() - 0.5) * (1.4 - radius * 0.13))
      const heat = (1 - Math.min(radius / 3.9, 1)) * 0.94 + rand() * 0.05
      colors.push(palette.r + (1 - palette.r) * heat, palette.g + (0.96 - palette.g) * heat, palette.b + (0.91 - palette.b) * heat)
      sizes.push(dust ? 0.5 + rand() * 0.62 : 0.11 + rand() ** 4 * 0.29)
      weights.push(dust ? 0.026 + rand() * 0.025 : (0.17 + rand() * 0.43) * (1 - radius * 0.06))
    }
    return pointGeometry(positions, colors, sizes, weights)
  }, [id, color])
  const variation = useMemo(() => random(id + '/plane')(), [id])
  useFrame((_, delta) => {
    if (motion && group.current) group.current.rotation.z += Math.min(delta, 0.04) * 0.022
  })
  return <>
    <group rotation={[0.66 + variation * 0.23, (variation - 0.5) * 0.89, (variation - 0.5) * 1.4]}>
      <group ref={group}><Particles geometry={geometry} /></group>
    </group>
    <Halo size={7.5} color={color} power={focused ? 2.05 : 1.43} />
  </>
}

export function Body({ id, color, glyph, position, scale, motion, onSelect, onHover, orbitCenter, focused = false }: {
  id: string; color: string; glyph: Visual['glyph']; position: Point; scale: number; motion: boolean; focused?: boolean;
  onSelect?: () => void; onHover?: (hovered: boolean) => void; orbitCenter?: Point;
}) {
  const surface = useRef<Group>(null)
  const body = useRef<Group>(null)
  const phase = (seed(id) % 100) * 0.0628
  const kind = glyph === 'star' ? 1 : 0
  const variation = useMemo(() => random(id + '/surface')(), [id])
  const bodyColor = useMemo(() => {
    const tint = new Color(color)
    if (glyph === 'planet' || glyph === 'moon') {
      const mineral = new Color().setHSL(variation, 0.43, 0.58)
      tint.lerp(mineral, 0.42)
    }
    return tint
  }, [color, glyph, variation])
  const uniforms = useMemo(() => ({
    hue: { value: bodyColor },
    offset: { value: variation * 200 },
    star: { value: kind },
    focused: { value: 0 },
  }), [bodyColor, kind, variation])
  useFrame(({ clock }, delta) => {
    const target = focused ? 1 : 0
    const current = uniforms.focused.value
    uniforms.focused.value = motion ? current + (target - current) * Math.min(delta * 11, 1) : target
    if (body.current && orbitCenter) {
      body.current.position.set(...(motion ? orbitOffset(position, orbitCenter, clock.elapsedTime, phase) : position))
    }
    if (motion && surface.current) surface.current.rotation.y += Math.min(delta, 0.04) * 0.17
  })
  const radius = glyph === 'star' ? 0.85 : glyph === 'planet' ? 1.46 : 1.2
  return <group ref={body} position={position} scale={scale}>
    {onSelect && <mesh
      onClick={event => { if (event.delta <= 5) { event.stopPropagation(); onSelect() } }}
      onPointerOver={event => { event.stopPropagation(); onHover?.(true) }}
      onPointerOut={() => onHover?.(false)}>
      <sphereGeometry args={[glyph === 'galaxy' ? 6 : radius * 1.35, 12, 8]} />
      <meshBasicMaterial colorWrite={false} depthWrite={false} />
    </mesh>}
    {glyph === 'galaxy' ? <Galaxy id={id} color={color} motion={motion} focused={focused} /> : <>
      <group ref={surface} rotation={[0.25, variation * 6, 0.17]}>
        <mesh>
          <sphereGeometry args={[radius, 32, 24]} />
          <shaderMaterial uniforms={uniforms} vertexShader={surfaceVert} fragmentShader={surfaceFrag} toneMapped={false} />
        </mesh>
      </group>
      {glyph === 'planet' && <mesh>
        <sphereGeometry args={[radius * 1.07, 32, 24]} />
        <shaderMaterial uniforms={uniforms} vertexShader={surfaceVert} fragmentShader={atmosphereFrag}
          transparent depthWrite={false} side={BackSide} blending={AdditiveBlending} toneMapped={false} />
      </mesh>}
      {glyph === 'planet' && variation > 0.62 && <mesh rotation={[0.99, variation - 0.5, 0.27]}>
        <ringGeometry args={[radius * 1.38, radius * 1.72, 64]} />
        <meshBasicMaterial color={color} side={DoubleSide} transparent opacity={0.23} depthWrite={false} />
      </mesh>}
      {glyph === 'star' && <Halo size={5.2} color={color} power={1.6} />}
    </>}
  </group>
}
