import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import { AdditiveBlending, BackSide, BufferGeometry, Line, LineDashedMaterial, MathUtils, Vector3 } from 'three'
import type { Group } from 'three'
import type { Graph, GraphNode, Path } from '@atlas/graph'
import { Body, DeepField } from './celestial.tsx'
import { Flight, type FlightRef, type FlightStatus, type Navigation } from './flight.tsx'
import { FlightDust } from './flight-dust.tsx'
import { placeMarker, type Rect } from './markers.ts'
import { family, levelScale, orbitOffset, seed, trace, type Placement, type Point } from './layout.ts'

export type { Point }

interface SceneProps {
  graph: Graph
  path: Path
  capability?: string
  coverage: boolean
  links: boolean
  motion: boolean
  mode: 'pilot' | 'orbit'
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

function LabelPositions({ items, unit, elements, orbitCenter, status, stage }: {
  items: Placement[]; unit: number; elements: MarkerElements; orbitCenter?: Point;
  status: FlightRef; stage: string;
}) {
  const projection = useMemo(() => new Vector3(), [])
  const canvas = useThree(state => state.gl.domElement)
  const invalidate = useThree(state => state.invalidate)
  const obstacles = useRef<{ bounds: Rect; occupied: Rect[]; sizes: Map<string, { width: number; height: number }> }>(null)

  useLayoutEffect(() => {
    const explorer = canvas.closest('.explorer')
    if (!explorer) return
    const topbar = explorer.querySelector('.breadcrumbs')
    const footer = explorer.querySelector('.map-footer')
    const panels = [...explorer.querySelectorAll('.intro, .inspector')]
    function measure() {
      const viewport = canvas.getBoundingClientRect()
      const bounds = {
        left: 9, right: viewport.width - 9,
        top: (topbar?.getBoundingClientRect().bottom ?? viewport.top + 64) - viewport.top + 9,
        bottom: (footer?.getBoundingClientRect().top ?? viewport.bottom) - viewport.top - 5,
      }
      const occupied = panels.map(panel => {
        const rect = panel.getBoundingClientRect()
        return { left: rect.left - viewport.left, top: rect.top - viewport.top,
          right: rect.right - viewport.left, bottom: rect.bottom - viewport.top }
      })
      const sizes = new Map([...elements].map(([id, el]) => [id, { width: el.offsetWidth, height: el.offsetHeight }]))
      obstacles.current = { bounds, occupied, sizes }
      invalidate()
    }
    const observer = new ResizeObserver(measure)
    for (const element of [canvas, topbar, footer, ...panels, ...elements.values()]) {
      if (element) observer.observe(element)
    }
    measure()
    return () => observer.disconnect()
  }, [canvas, elements, invalidate, items, stage])

  useFrame(({ camera, size, clock }) => {
    const layout = obstacles.current
    if (!layout) return
    const placed = [...layout.occupied]
    for (const item of items) {
      const label = elements.get(item.node.id)
      const dimensions = layout.sizes.get(item.node.id)
      if (!label || !dimensions?.width) continue
      const phase = (seed(item.node.id) % 100) * 0.0628
      const point = orbitCenter ? orbitOffset(item.position, orbitCenter, clock.elapsedTime, phase) : item.position
      projection.set(point[0], point[1] - 1.4 * unit, point[2]).project(camera)
      const x = (projection.x + 1) * size.width / 2
      const y = (1 - projection.y) * size.height / 2
      const rect = !status.current.active && projection.z > -1 && projection.z < 1
        ? placeMarker(x, y, dimensions.width, dimensions.height, layout.bounds, placed, size.width < 760)
        : undefined
      const visibility = rect ? 'visible' : 'hidden'
      if (rect) {
        placed.push(rect)
        const transform = `translate3d(${Math.round(rect.left)}px,${Math.round(rect.top)}px,0)`
        const attachX = MathUtils.clamp(x, rect.left + 7, rect.right - 7)
        const attachY = y < rect.top ? rect.top : rect.bottom
        const dx = x - attachX
        const dy = y - attachY
        const length = Math.hypot(dx, dy)
        const leader = label.firstElementChild as HTMLElement
        if (length > 14) {
          leader.style.display = 'block'
          leader.style.width = `${Math.round(length)}px`
          leader.style.transform = `translate(${Math.round(attachX - rect.left)}px,${Math.round(attachY - rect.top)}px) rotate(${Math.atan2(dy, dx)}rad)`
        } else if (leader.style.display !== 'none') {
          leader.style.display = 'none'
        }
        if (label.style.transform !== transform) label.style.transform = transform
      }
      if (label.style.visibility !== visibility) label.style.visibility = visibility
    }
  })
  return null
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
  const key = path.join('/')
  return useMemo(() => ({ active, center, lineage, nearby, parentColor, unit, key }),
    [active, center, lineage, nearby, parentColor, unit, key])
}

function objectColor(graph: Graph, node: GraphNode, parentColor?: string) {
  return node.color ?? parentColor ?? graph.visual(node).color
}

type SceneModel = ReturnType<typeof useSceneModel>

function bodyScale(graph: Graph, unit: number, node: GraphNode, coverage: boolean, home: boolean) {
  const metric = coverage ? graph.coverage(node) : null
  const size = !coverage || graph.dataset.sizing?.type !== node.type ? 1
    : metric === null ? 0.72 : 0.78 + Math.min(Math.log2(1 + metric), 4) * 0.23
  return unit * size * (home ? 1.12 : 1)
}

function ArrivalBody({ status, from, to, children }: {
  status: FlightRef; from: number; to: number; children: React.ReactNode;
}) {
  const group = useRef<Group>(null)
  useFrame(() => {
    const progress = MathUtils.smootherstep(status.current.progress, 0.17, 0.94)
    group.current?.scale.setScalar(MathUtils.lerp(from, to, progress))
  })
  return <group ref={group} scale={to}>{children}</group>
}

function ProgressMeter({ status, bar }: { status: FlightRef; bar: React.RefObject<HTMLDivElement | null> }) {
  useFrame(() => {
    if (bar.current) bar.current.style.transform = `scaleX(${status.current.progress})`
  })
  return null
}

function Objects({ graph, coverage, links, motion, mode, navigation, onSelect, model,
  onHover, hot, elements, departure, status, onTravel, meter }: SceneProps & {
  model: SceneModel;
  departure?: SceneModel;
  status: FlightRef;
  onTravel: (active: boolean) => void;
  meter: React.RefObject<HTMLDivElement | null>;
  onHover: (id?: string) => void;
  hot?: string;
  elements: MarkerElements;
}) {
  const { active, center, lineage, nearby, parentColor, unit, key } = model
  const labels = useMemo(() => nearby.slice(0, 30), [nearby])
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
  const activeScale = unit * (activeGlyph === 'galaxy' ? 0.85 : activeGlyph === 'planet' ? 4.1 : nearby.length ? 2.9 : 4.15)
  const appearedInDeparture = departure && departure.nearby.some(item => item.path.join('/') === key)
  const arrivalFromScale = active && departure && appearedInDeparture
    ? bodyScale(graph, departure.unit, active.node, coverage, !departure.active)
    : activeScale
  const behind = departure?.nearby.filter(item => {
    const pathKey = item.path.join('/')
    return pathKey !== key && pathKey !== previous?.path.join('/') && !nearby.some(node => node.path.join('/') === pathKey)
  }).slice(0, 27) ?? []

  return <>
    <Sky />
    <DeepField motion={motion} />
    <Flight center={center} unit={unit} home={root} motion={motion} navigation={navigation}
      mode={mode} status={status} onTravel={onTravel} />
    <FlightDust status={status} />
    <ProgressMeter status={status} bar={meter} />
    <Orbits center={center} unit={unit} home={root} />
    {departure && behind.map(item => <Body key={`departure/${item.path.join('/')}`} id={item.node.id}
      position={item.position} color={objectColor(graph, item.node, departure.parentColor)} glyph={graph.visual(item.node).glyph}
      scale={bodyScale(graph, departure.unit, item.node, coverage, !departure.active)} motion={false} />)}
    {previous && active && <Body key={previous.path.join('/')} id={previous.node.id}
      position={previous.position} color={tint(previous.node)} glyph={graph.visual(previous.node).glyph}
      scale={levelScale(previous.path.length) * 0.8} motion={false} />}
    {links && routes.map(route => <Dashes key={route.id} points={route.points}
      unit={unit} color={parentColor ?? '#9fa7ef'} opacity={route.id === hot ? 0.72 : 0.32} animated={motion} />)}
    {active && activeGlyph && <group key={key} position={center}>
      <ArrivalBody status={status} from={arrivalFromScale} to={activeScale}>
        <Body id={active.node.id} position={[0, 0, 0]} color={tint(active.node)}
          glyph={activeGlyph} scale={1} motion={motion} focused />
      </ArrivalBody>
    </group>}
    {nearby.map(item => {
      const color = tint(item.node)
      const glyph = graph.visual(item.node).glyph
      return <Body key={item.path.join('/')} id={item.node.id} color={color} glyph={glyph} position={item.position}
        scale={bodyScale(graph, unit, item.node, coverage, root)} motion={motion} focused={hot === item.node.id} orbitCenter={root ? undefined : center} onSelect={() => onSelect(item.path)}
        onHover={over => onHover(over ? item.node.id : undefined)} />
    })}
    <LabelPositions items={labels} unit={unit} elements={elements} status={status} stage={key}
      orbitCenter={motion && !root ? center : undefined} />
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
  const previous = useRef(model)
  const status = useRef<FlightStatus>({ active: false, progress: 1, thrust: 0 })
  const meter = useRef<HTMLDivElement>(null)
  const [departure, setDeparture] = useState<SceneModel>()
  const [flying, setFlying] = useState(false)
  useLayoutEffect(() => {
    if (props.motion && previous.current.key !== model.key) setDeparture(previous.current)
    previous.current = model
  }, [model, props.motion])
  const onTravel = useCallback((active: boolean) => {
    setFlying(active)
    if (!active) setDeparture(undefined)
  }, [])

  return <>
    <Canvas dpr={[1, 1.5]} frameloop={props.motion ? 'always' : 'demand'} className="atlas-canvas"
      gl={{ alpha: false, antialias: window.devicePixelRatio < 1.6, powerPreference: 'high-performance' }}
      camera={{ position: [-11, 1, 79], fov: 43, near: 0.03, far: 1600 }}>
      <Objects {...props} model={model} hot={hot} onHover={setHot} elements={elements}
        departure={departure} status={status} onTravel={onTravel} meter={meter} />
      <AdaptiveCanvas motion={props.motion} onFailure={props.onFailure} />
      <StellarBloom />
    </Canvas>
    {flying && <div className="flight-overlay" role="status">
      <span className="flight-sight" aria-hidden="true" />
      <div className="flight-readout">
        <span>{model.active ? `Flying to ${model.active.node.shortName ?? model.active.node.name}` : 'Returning to the universe'}</span>
        <div className="flight-meter" aria-hidden="true"><div ref={meter} /></div>
      </div>
    </div>}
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
        <span className="map-label-leader" aria-hidden="true" />
        <span className="map-label-marker" aria-hidden="true" />
        <span>{item.node.shortName ?? item.node.name}</span>
      </button>)}
    </div>
  </>
}
