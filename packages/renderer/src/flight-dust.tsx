import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, BufferGeometry } from 'three'
import type { LineSegments } from 'three'
import type { FlightRef } from './flight.tsx'
import { random } from './layout.ts'

const vertex = `
  attribute float tip;
  uniform float distance;
  uniform float thrust;
  varying float shine;
  void main() {
    float depth = mod(position.z - distance, 1.0);
    float z = .38 + depth * 8.3;
    float falloff = smoothstep(.02,.16,depth) * (1.0 - smoothstep(.72,1.0,depth));
    shine = falloff * thrust * mix(.02,.43,tip);
    gl_Position = projectionMatrix * vec4(position.xy, -z - (1.0 - tip) * thrust * .93, 1.0);
  }
`
const fragment = `
  varying float shine;
  void main() {
    gl_FragColor = vec4(.63,.75,1.0,shine);
    #include <colorspace_fragment>
  }
`

export function FlightDust({ status }: { status: FlightRef }) {
  const mesh = useRef<LineSegments>(null)
  const uniforms = useMemo(() => ({ distance: { value: 0 }, thrust: { value: 0 } }), [])
  const geometry = useMemo(() => {
    const next = random('camera-dust')
    const points = []
    const endpoints = []
    for (let i = 0; i < 140; i++) {
      const angle = next() * Math.PI * 2
      const radius = 0.65 + Math.sqrt(next()) * 4.15
      const point = [Math.cos(angle) * radius, Math.sin(angle) * radius, next()]
      points.push(...point, ...point)
      endpoints.push(1, 0)
    }
    return new BufferGeometry()
      .setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
      .setAttribute('tip', new BufferAttribute(new Float32Array(endpoints), 1))
  }, [])

  useEffect(() => () => geometry.dispose(), [geometry])
  useFrame((_, delta) => {
    const thrust = status.current.thrust
    if (mesh.current) mesh.current.visible = status.current.active && thrust > 0.007
    uniforms.distance.value = (uniforms.distance.value + Math.min(delta, 0.065) * thrust * 0.73) % 1
    uniforms.thrust.value = thrust
  })

  return <lineSegments ref={mesh} geometry={geometry} visible={false} frustumCulled={false} renderOrder={8}>
    <shaderMaterial vertexShader={vertex} fragmentShader={fragment} uniforms={uniforms} transparent
      blending={AdditiveBlending} depthTest={false} depthWrite={false} toneMapped={false} />
  </lineSegments>
}
