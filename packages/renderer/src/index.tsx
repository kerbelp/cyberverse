import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import { AdditiveBlending, BackSide, BufferGeometry, Line, LineDashedMaterial, MathUtils, Vector3 } from 'three'
import type { Graph, GraphNode, Path } from '@atlas/graph'
import { Body, DeepField } from './celestial.tsx'
import { family, levelScale, orbitOffset, seed, trace, type Placement, type Point } from './layout.ts'

export type { Point }

type Navigation = { kind: 'in' | 'out' | 'reset' | 'pan-left' | 'pan-right' | 'pan-up' | 'pan-down'; sequence: number }
interface SceneProps {
  graph: Graph
  path: Path
  capability?: string
  coverage: boolean
  links: boolean
  motion: boolean
  navigation: Navigation
  onSelect: (path: Path) => void
  onFailure: () => void
}

const skyVertex = `
  varying vec3 ray;
  void main() {
    ray = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }
`
const skyFragment = `
  varying vec3 ray;
  float hash(vec3 p) { return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
  float noise(vec3 p) {
    vec3 i=floor(p), f=fract(p);
    f=f*f*(3.0-2.0*f);
    return mix(
      mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
  }
  float fbm(vec3 p) {
    return noise(p) * .57 + noise(p*2.17) * .27 + noise(p*4.53) * .12 + noise(p*9.41) * .04;
  }
  void main() {
    vec3 dir = normalize(ray);
    float band = exp(-abs(dot(dir, normalize(vec3(.36,.83,.04))))*4.8);
    float fold = fbm(dir*9.9+vec3(14.0));
    float n = fbm(dir*6.2+fold*2.9);
    float wisps = pow(clamp(n*1.22,0.,1.),2.8)*band;
    float dust = smoothstep(.44,.72, fbm(dir*12.0 - fold)) * band;
    vec3 violet = vec3(.09,.050,.17);
    vec3 cobalt = vec3(.025,.094,.16);
    vec3 nebula = mix(violet,cobalt,smoothstep(.26,.69,fold));
    vec3 sky = vec3(.012,.016,.034) + nebula*wisps*1.05 + vec3(.015,.025,.049)*dust;
    gl_FragColor = vec4(sky,1.);
    #include <colorspace_fragment>
  }
`
function Sky() {
  return <mesh renderOrder={-10}>
    <sphereGeometry args={[820, 36, 24]} />
    <shaderMaterial vertexShader={skyVertex} fragmentShader={skyFragment} side={BackSide}
      depthWrite={false} toneMapped={false} />
  </mesh>
}

function Dashes({ points, color, opacity, unit, animated = false }: {
  points: Point[]; color: string; opacity: number; unit: number; animated?: boolean;
}) {
  const object = useMemo(() => {
    const geometry = new BufferGeometry().setFromPoints(points.map(point => new Vector3(...point)))
    const material = new LineDashedMaterial({
      color, transparent: true, opacity, dashSize: 0.22 * unit, gapSize: 0.19 * unit, depthWrite: false,
      blending: AdditiveBlending,
    })
    const line = new Line(geometry, material)
    line.computeLineDistances()
    return line
  }, [points, color, opacity, unit])
  useFrame(({ clock }) => {
    if (animated) object.material.opacity = opacity * (0.86 + Math.sin(clock.elapsedTime * 1.4) * 0.14)
  })
  useEffect(() => () => { object.geometry.dispose(); object.material.dispose() }, [object])
  return <primitive object={object} />
}

function Orbits({ center, unit, home }: { center: Point; unit: number; home: boolean }) {
  const rings = useMemo(() => (home ? [11, 20, 31, 42] : [8, 16, 25]).map(radius =>
    Array.from({ length: 129 }, (_, index): Point => {
      const angle = index / 128 * 2 * Math.PI
      return [center[0] + Math.cos(angle) * radius * unit * 1.22,
        center[1] + Math.sin(angle) * radius * unit * 0.65,
        center[2] - 2.5 * unit + Math.sin(angle) * radius * unit * .11]
    })), [center, unit, home])
  return <>{rings.map((points, index) =>
    <Dashes key={index} points={points} color="#8393d2" opacity={home ? 0.16 : 0.22} unit={unit} />)}</>
}

type MarkerElements = Map<string, HTMLButtonElement>

function LabelPositions({ items, unit, elements, orbitCenter }: {
  items: Placement[]; unit: number; elements: MarkerElements; orbitCenter?: Point;
}) {
  const projection = useMemo(() => new Vector3(), [])
  useFrame(({ camera, size, clock }) => {
    const used: { x: number; y: number; width: number }[] = []
    for (const item of items) {
      const label = elements.get(item.node.id)
      if (!label) continue
      const phase = (seed(item.node.id) % 100) * 0.0628
      const [px, py, pz] = orbitCenter ? orbitOffset(item.position, orbitCenter, clock.elapsedTime, phase) : item.position
      projection.set(px, py - 2.75 * unit, pz).project(camera)
      const markerX = (projection.x + 1) * size.width / 2
      const markerY = (1 - projection.y) * size.height / 2
      const compact = size.width < 760
      const width = Math.min(190, 26 + (item.node.shortName ?? item.node.name).length * 6.1)
      const x = compact ? MathUtils.clamp(markerX, width / 2 + 8, size.width - width / 2 - 8) : markerX
      const placements = compact ? [markerY, markerY + 21, markerY - 26] : [markerY]
      const y = placements.find(y => y > (compact ? 148 : 80) && y < size.height - 72 &&
        used.every(other => Math.abs(x - other.x) > (width + other.width) / 2 + 7 || Math.abs(y - other.y) > 26))
      const visible = y !== undefined && projection.z > -1 && projection.z < 1 &&
        markerX > 0 && markerX < size.width && x > width / 2 + 6 && x < size.width - width / 2 - 6
      if (visible) used.push({ x, y, width })
      const visibility = visible ? 'visible' : 'hidden'
      if (visible) label.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0) translate(-50%,-50%)`
      if (label.style.visibility !== visibility) label.style.visibility = visibility
    }
  })
  return null
}

function Flight({ center, unit, home, navigation, motion }: {
  center: Point; unit: number; home: boolean; navigation: Navigation; motion: boolean;
}) {
  const controls = useRef<CameraControlsImpl>(null)
  const fixed = useMemo(() => new Vector3(), [])
  const size = useThree(state => state.size)
  const mounted = useRef(false)
  const compact = size.width < 760
  const aspect = size.width / Math.max(size.height, 1)
  const fit = Math.max(compact ? 84 : 79, (compact ? 85 : home ? 104 : 92) / (0.78 * aspect))
  const shift = compact ? 0 : home ? -11 : 9.5
  const height = home ? (compact ? -14 : -1.5) : (compact ? -8 : 0)
  useLayoutEffect(() => {
    const control = controls.current
    if (!control) return
    const [x, y, z] = center
    control.smoothTime = 0.69
    const tx = x + shift * unit
    const ty = y + height * unit
    void control.setLookAt(tx, ty + unit * 1.45, z + fit * unit, tx, ty, z, mounted.current && motion)
    mounted.current = true
  }, [center, unit, shift, height, fit, motion])

  useEffect(() => {
    const control = controls.current
    if (!control || navigation.sequence === 0) return
    if (navigation.kind === 'reset') {
      const [x, y, z] = center
      void control.setLookAt(x + shift * unit, y + (height + 1.45) * unit, z + fit * unit,
        x + shift * unit, y + height * unit, z, motion)
    } else if (navigation.kind === 'in' || navigation.kind === 'out') {
      void control.dolly(control.distance * (navigation.kind === 'in' ? 0.18 : -0.22), motion)
    } else {
      const amount = control.distance * 0.065
      const direction = navigation.kind
      void control.truck(direction === 'pan-left' ? -amount : direction === 'pan-right' ? amount : 0,
        direction === 'pan-up' ? amount : direction === 'pan-down' ? -amount : 0, motion)
    }
    // Apply the command only when the operator issues it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation])
  useFrame(({ camera }) => {
    controls.current?.getTarget(fixed)
    const near = MathUtils.clamp(camera.position.distanceTo(fixed) * 0.0012, 0.0000001, 0.09)
    if (Math.abs(near - camera.near) > Math.max(0.00000001, near * 0.08)) {
      camera.near = near
      camera.updateProjectionMatrix()
    }
  })
  return <CameraControls ref={controls} minDistance={0.000002} maxDistance={500}
    dollySpeed={0.58} azimuthRotateSpeed={0.48} polarRotateSpeed={0.48}
    draggingSmoothTime={motion ? 0.12 : 0.01} />
}

function useSceneModel({ graph, path, capability, links }: SceneProps) {
  const lineage = useMemo(() => trace(graph, path), [graph, path])
  const active = lineage.at(-1)
  const center = useMemo<Point>(() => active?.position ?? [0, 0, 0], [active])
  const unit = levelScale(lineage.length)
  const parentColor = lineage[0]?.node.color
  const children = useMemo(() => family(graph, path, center), [graph, path, center])
  const contrast = useMemo(() => active && links
    ? graph.peers(active.node.id, capability).map(peer => peer.node) : [], [active, capability, graph, links])
  const selectedPeers = useMemo(() => active && links && !capability && !children.length
    ? [...new Set(graph.related(active.node.id).map(edge => edge.from === active.node.id ? edge.to : edge.from))]
      .slice(0, 12).map(id => graph.get(id)) : [], [active, capability, children.length, graph, links])
  const nearby = useMemo(() => {
    if (contrast.length || selectedPeers.length) {
      return family(graph, path, center, (contrast.length ? contrast : selectedPeers).slice(0, 16))
        .map(item => ({ ...item, path: [...graph.locate(item.node.id, path)] }))
    }
    return children.slice(0, 64)
  }, [children, contrast, selectedPeers, graph, path, center])
  return { active, center, lineage, nearby, parentColor, unit }
}

function objectColor(graph: Graph, node: GraphNode, parentColor?: string) {
  return node.color ?? parentColor ?? graph.visual(node).color
}

function Objects({ graph, coverage, links, motion, navigation, onSelect, model, onHover, hot, elements }: SceneProps & {
  model: ReturnType<typeof useSceneModel>;
  onHover: (id?: string) => void;
  hot?: string;
  elements: MarkerElements;
}) {
  const { active, center, lineage, nearby, parentColor, unit } = model
  const routes = useMemo(() => nearby.filter(item => active || item.node.id === hot).map(item => {
    const points = Array.from({ length: 29 }, (_, index): Point => {
      const t = index / 28
      const lift = Math.sin(t * Math.PI) * 2.0 * unit
      return center.map((start, axis) => MathUtils.lerp(start, item.position[axis], t) + (axis === 1 ? lift : 0)) as Point
    })
    return { id: item.node.id, points }
  }), [active, hot, nearby, center, unit])
  const tint = (node: GraphNode) => objectColor(graph, node, parentColor)
  const root = !active
  const activeGlyph = active && graph.visual(active.node).glyph
  const previous = lineage.at(-2)
  const activeScale = activeGlyph === 'galaxy' ? unit * 0.67 : unit * (nearby.length ? 2.25 : 4.15)

  return <>
    <Sky />
    <DeepField motion={motion} />
    <Flight center={center} unit={unit} home={root} motion={motion} navigation={navigation} />
    <Orbits center={center} unit={unit} home={root} />
    {previous && active && <Body key={previous.path.join('/')} id={previous.node.id}
      position={previous.position} color={tint(previous.node)} glyph={graph.visual(previous.node).glyph}
      scale={levelScale(previous.path.length) * 0.8} motion={false} />}
    {links && routes.map(route => <Dashes key={route.id} points={route.points}
      unit={unit} color={parentColor ?? '#9fa7ef'} opacity={route.id === hot ? 0.72 : 0.32} animated={motion} />)}
    {active && activeGlyph && <Body key={active.path.join('/')} id={active.node.id}
      position={center} color={tint(active.node)} glyph={activeGlyph} scale={activeScale} motion={motion} focused />}
    {nearby.map(item => {
      const color = tint(item.node)
      const metric = coverage ? graph.coverage(item.node) : null
      const glyph = graph.visual(item.node).glyph
      const size = !coverage || graph.dataset.sizing?.type !== item.node.type ? 1
        : metric === null ? 0.72 : 0.78 + Math.min(Math.log2(1 + metric), 4) * 0.23
      return <Body key={item.path.join('/')} id={item.node.id} color={color} glyph={glyph} position={item.position}
        scale={unit * size * (root ? 1.12 : 1)} motion={motion} focused={hot === item.node.id} orbitCenter={root ? undefined : center} onSelect={() => onSelect(item.path)}
        onHover={over => onHover(over ? item.node.id : undefined)} />
    })}
    <LabelPositions items={nearby.slice(0, 30)} unit={unit} elements={elements} orbitCenter={motion && !root ? center : undefined} />
  </>
}

function AdaptiveCanvas({ motion, onFailure }: { motion: boolean; onFailure: () => void }) {
  const gl = useThree(state => state.gl)
  const setDpr = useThree(state => state.setDpr)
  const elapsed = useRef(0)
  const samples = useRef(0)
  const frameTime = useRef(0)
  useEffect(() => {
    const canvas = gl.domElement
    canvas.addEventListener('webglcontextlost', onFailure)
    return () => canvas.removeEventListener('webglcontextlost', onFailure)
  }, [gl, onFailure])
  useFrame((_, delta) => {
    if (!motion || elapsed.current > 7 || delta > 0.28) return
    elapsed.current += delta
    samples.current++
    frameTime.current += delta
    if (samples.current === 60) {
      if (frameTime.current / samples.current > 0.035) setDpr(1)
      samples.current = 0
      frameTime.current = 0
    }
  })
  return null
}

function StellarBloom() {
  const width = useThree(state => state.size.width)
  if (width <= 760) return null
  return <EffectComposer multisampling={0}>
    <Bloom intensity={0.52} luminanceThreshold={1.04} luminanceSmoothing={0.19} mipmapBlur levels={5} radius={0.64} />
  </EffectComposer>
}

export default function Universe(props: SceneProps) {
  const [hot, setHot] = useState<string>()
  const elements = useMemo<MarkerElements>(() => new Map(), [])
  const model = useSceneModel(props)
  return <>
    <Canvas dpr={[1, 1.5]} frameloop={props.motion ? 'always' : 'demand'} className="atlas-canvas"
      gl={{ alpha: false, antialias: window.devicePixelRatio < 1.6, powerPreference: 'high-performance' }}
      camera={{ position: [-11, 1, 79], fov: 43, near: 0.03, far: 1600 }}>
      <Objects {...props} model={model} hot={hot} onHover={setHot} elements={elements} />
      <AdaptiveCanvas motion={props.motion} onFailure={props.onFailure} />
      <StellarBloom />
    </Canvas>
    <div className="map-marker-layer">
      {model.nearby.slice(0, 30).map(item => <button key={item.path.join('/')}
        ref={element => {
          if (element) elements.set(item.node.id, element)
          else elements.delete(item.node.id)
        }}
        className={hot === item.node.id ? 'map-label map-label-hover' : 'map-label'}
        style={{ '--entity-color': objectColor(props.graph, item.node, model.parentColor) } as React.CSSProperties}
        onClick={() => props.onSelect(item.path)} onPointerEnter={() => setHot(item.node.id)}
        onPointerLeave={() => setHot(undefined)} data-node={item.node.id} title={item.node.name}>
        <span className="map-label-marker" />
        {item.node.shortName ?? item.node.name}
      </button>)}
    </div>
  </>
}
