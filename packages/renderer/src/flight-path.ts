import { CubicBezierCurve3, MathUtils, Matrix4, Quaternion, Vector3 } from 'three'

export interface CameraPose {
  eye: Vector3
  aim: Vector3
  fov: number
}

const up = new Vector3(0, 1, 0)
const back = new Vector3(0, 0, -1)

export function planFlight(start: CameraPose, destination: CameraPose, landmark: Vector3, orientation: Quaternion) {
  const displacement = destination.eye.clone().sub(start.eye)
  const distance = displacement.length()
  const forward = displacement.clone().normalize()
  const side = new Vector3().crossVectors(forward, up).normalize()
  const bankDirection = displacement.x < 0 ? -1 : 1
  const arc = side.multiplyScalar(distance * 0.115 * bankDirection)
  const fromHandle = start.eye.clone().addScaledVector(displacement, 0.28).add(arc)
    .addScaledVector(up, distance * 0.047)
  const arrivalDirection = destination.eye.clone().sub(landmark).normalize()
  const arrivalHandle = destination.eye.clone().addScaledVector(arrivalDirection, distance * 0.24)
  const curve = new CubicBezierCurve3(start.eye, fromHandle, arrivalHandle, destination.eye)
  const initial = orientation.clone()
  const ending = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(destination.eye, destination.aim, up))
  const lookMatrix = new Matrix4()
  const look = new Quaternion()
  const roll = new Quaternion()

  return {
    duration: MathUtils.clamp(1.28 + 0.31 * Math.log2(1 + distance / destination.eye.distanceTo(landmark)), 1.45, 2.85),
    sample(progress: number, eye: Vector3, orientation: Quaternion) {
      const t = MathUtils.clamp(progress, 0, 1)
      const travel = MathUtils.smootherstep(t, 0, 1)
      curve.getPoint(1 - (1 - travel) ** 1.18, eye)
      const turn = MathUtils.smootherstep(t, 0, 0.45)
      const settle = MathUtils.smootherstep(t, 0.58, 1)
      look.setFromRotationMatrix(lookMatrix.lookAt(eye, landmark, up))
      orientation.copy(initial).slerp(look, turn).slerp(ending, settle)
      const thrust = Math.sin(Math.PI * t) ** 2
      const bank = Math.sin(Math.PI * t * 2) * thrust * bankDirection * 0.11
      orientation.multiply(roll.setFromAxisAngle(back, bank))
      return { fov: MathUtils.lerp(start.fov, destination.fov, travel) + thrust * 10, thrust }
    },
  }
}
