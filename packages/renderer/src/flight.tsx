import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { MathUtils, Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import { planFlight, type CameraPose } from './flight-path.ts'
import type { Point } from './layout.ts'

export type Navigation = {
  kind: 'in' | 'out' | 'reset' | 'pan-left' | 'pan-right' | 'pan-up' | 'pan-down'
  sequence: number
}
export type FlightStatus = { active: boolean; progress: number; thrust: number }
export type FlightRef = RefObject<FlightStatus>
type ViewMode = 'pilot' | 'orbit'

function sync(control: CameraControlsImpl, eye: Vector3, aim: Vector3) {
  void control.setLookAt(eye.x, eye.y, eye.z, aim.x, aim.y, aim.z, false)
  control.update(0)
}

export function Flight({ center, unit, home, navigation, motion, mode, status, onTravel }: {
  center: Point; unit: number; home: boolean; navigation: Navigation; motion: boolean;
  mode: ViewMode; status: FlightRef; onTravel: (active: boolean) => void;
}) {
  const controls = useRef<CameraControlsImpl>(null)
  const camera = useThree(state => state.camera) as PerspectiveCamera
  const canvas = useThree(state => state.gl.domElement)
  const invalidate = useThree(state => state.invalidate)
  const { width, height } = useThree(state => state.size)
  const compact = width < 760
  const landmark = useMemo(() => new Vector3(...center), [center])
  const pose = useMemo<CameraPose>(() => {
    const aspect = width / Math.max(1, height)
    const field = home ? 43 : 47
    const viewWidth = compact ? (home ? 88 : 70) : home ? 104 : 98
    const fit = Math.max(home ? 79 : 67, viewWidth / (2 * Math.tan(MathUtils.degToRad(field / 2)) * aspect))
    const frame = landmark.clone().add(new Vector3(
      (compact ? 0 : home ? -11 : 11) * unit,
      (compact ? -15 : home ? -1.5 : 0.75) * unit,
      0,
    ))
    const eye = frame.clone().add(new Vector3((home ? 0 : 5) * unit, (home ? 1.45 : 5.4) * unit, fit * unit))
    return { eye, aim: frame, fov: field }
  }, [width, height, home, unit, compact, landmark])
  const previousLandmark = useRef<Vector3>(null)
  const active = useRef<{ path: ReturnType<typeof planFlight>; time: number }>(null)
  const lastCommand = useRef(0)
  const aim = useMemo(() => new Vector3(), [])
  const move = useMemo(() => new Vector3(), [])
  const right = useMemo(() => new Vector3(), [])
  const axis = useMemo(() => new Vector3(), [])
  const horizon = useMemo(() => new Vector3(0, 1, 0), [])

  function startFlight(control: CameraControlsImpl) {
    control.stop()
    control.enabled = false
    const start = { eye: camera.position.clone(), aim: control.getTarget(new Vector3(), false), fov: camera.fov }
    active.current = { path: planFlight(start, pose, landmark, camera.quaternion), time: 0 }
    status.current = { active: true, progress: 0, thrust: 0 }
    onTravel(true)
  }

  useLayoutEffect(() => {
    const control = controls.current
    if (!control) return
    const changed = previousLandmark.current !== null && previousLandmark.current !== landmark
    previousLandmark.current = landmark
    if (motion && (changed || active.current)) {
      startFlight(control)
    } else {
      active.current = null
      status.current = { active: false, progress: 1, thrust: 0 }
      control.enabled = mode === 'orbit'
      camera.fov = pose.fov
      camera.updateProjectionMatrix()
      sync(control, pose.eye, pose.aim)
      onTravel(false)
    }
    invalidate()
    // A mode change preserves the current camera pose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, pose, landmark, motion, invalidate, onTravel, status])

  useLayoutEffect(() => {
    if (controls.current) controls.current.enabled = mode === 'orbit' && !active.current
  }, [mode])

  function steer(control: CameraControlsImpl, dx: number, dy: number) {
    const position = camera.position
    camera.getWorldDirection(axis).applyAxisAngle(horizon, -dx * 0.0035)
    const pitch = MathUtils.clamp(Math.asin(axis.y) - dy * 0.0035, -1.18, 1.18)
    const yaw = Math.atan2(axis.x, -axis.z)
    axis.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
    aim.copy(position).addScaledVector(axis, Math.max(control.distance, 0.015 * unit))
    sync(control, position, aim)
    invalidate()
  }

  function translate(control: CameraControlsImpl, fore: number, strafe: number, lift = 0) {
    camera.getWorldDirection(axis)
    right.crossVectors(axis, horizon).normalize()
    move.copy(axis).multiplyScalar(fore).addScaledVector(right, strafe).addScaledVector(horizon, lift)
    aim.copy(camera.position).add(move)
    aim.sub(landmark).clampLength(5 * unit, pose.eye.distanceTo(landmark) * 2.25).add(landmark)
    move.copy(aim).sub(camera.position)
    axis.copy(aim)
    control.getTarget(aim, false).add(move)
    sync(control, axis, aim)
    invalidate()
  }

  useEffect(() => {
    if (mode !== 'pilot') return
    const fingers = new Map<number, { x: number; y: number }>()
    function down(event: PointerEvent) {
      if (event.button !== 0) return
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    }
    function drag(event: PointerEvent) {
      const start = fingers.get(event.pointerId)
      if (!start) return
      const next = { x: event.clientX, y: event.clientY }
      fingers.set(event.pointerId, next)
      const control = controls.current
      if (!control || active.current) return
      if (fingers.size > 1) {
        const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1]
        if (other) {
          const before = Math.hypot(start.x - other.x, start.y - other.y)
          const after = Math.hypot(next.x - other.x, next.y - other.y)
          translate(control, (after - before) * unit * 0.17, 0)
        }
      } else {
        steer(control, next.x - start.x, next.y - start.y)
      }
    }
    function up(event: PointerEvent) { fingers.delete(event.pointerId) }
    function clear() { fingers.clear() }
    function wheel(event: WheelEvent) {
      event.preventDefault()
      const control = controls.current
      if (!control || active.current) return
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1)
      translate(control, -MathUtils.clamp(delta, -90, 90) * unit * 0.17, 0)
    }
    canvas.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', drag)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    canvas.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('blur', clear)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', drag)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
      window.removeEventListener('blur', clear)
    }
    // The pose and local scale determine translation limits and sensitivity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvas, mode, pose, unit])

  useEffect(() => {
    const control = controls.current
    if (!control || navigation.sequence === lastCommand.current) return
    lastCommand.current = navigation.sequence
    const kind = navigation.kind
    if (kind === 'reset') {
      if (motion && (active.current || camera.position.distanceTo(pose.eye) > unit * 0.08 ||
        control.getTarget(aim, false).distanceTo(pose.aim) > unit * 0.08)) {
        startFlight(control)
      } else {
        sync(control, pose.eye, pose.aim)
      }
    } else if (!active.current) {
      const forward = kind === 'in' ? 1 : kind === 'out' ? -1 : 0
      const side = kind === 'pan-left' ? -1 : kind === 'pan-right' ? 1 : 0
      const lift = kind === 'pan-up' ? 1 : kind === 'pan-down' ? -1 : 0
      const step = Math.max(unit * 3, camera.position.distanceTo(landmark) * 0.11)
      if (mode === 'pilot') translate(control, forward * step, side * step, lift * step)
      else if (forward) void control.dolly(forward * control.distance * 0.18, motion)
      else void control.truck(side * step, lift * step, motion)
    }
    invalidate()
    // Commands are consumed once, including across responsive layout changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation])

  useFrame((_, delta) => {
    const control = controls.current
    if (!control) return
    const flight = active.current
    if (flight) {
      flight.time += Math.min(delta, 0.065)
      const progress = Math.min(flight.time / flight.path.duration, 1)
      const frame = flight.path.sample(progress, camera.position, camera.quaternion)
      camera.fov = frame.fov
      camera.updateMatrixWorld()
      status.current.progress = progress
      status.current.thrust = frame.thrust
      if (progress === 1) {
        active.current = null
        status.current.active = false
        control.enabled = mode === 'orbit'
        sync(control, pose.eye, pose.aim)
        onTravel(false)
      }
    }
    const near = MathUtils.clamp(camera.position.distanceTo(landmark) * 0.0012, 0.0000001, 0.09)
    if (flight || Math.abs(camera.near - near) > near * 0.02) {
      camera.near = near
      camera.updateProjectionMatrix()
    }
  }, -0.5)

  return <CameraControls ref={controls} minDistance={0.000002} maxDistance={500}
    dollySpeed={0.58} azimuthRotateSpeed={0.48} polarRotateSpeed={0.48}
    draggingSmoothTime={motion ? 0.12 : 0.01} />
}
