import assert from 'node:assert/strict'
import test from 'node:test'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { planFlight } from '../src/flight-path.ts'
import { placeMarker, type Rect } from '../src/markers.ts'

test('a camera flight starts at the current view, banks around a curve, then settles on the destination', () => {
  const start = { eye: new Vector3(-11, 0, 79), aim: new Vector3(-11, 0, 0), fov: 43 }
  const destination = { eye: new Vector3(-21, 7, 17), aim: new Vector3(-20, 7, 0), fov: 47 }
  const landmark = new Vector3(-23, 7, 0)
  const initial = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(start.eye, start.aim, new Vector3(0, 1, 0)))
  const flight = planFlight(start, destination, landmark, initial)
  const position = new Vector3()
  const orientation = new Quaternion()
  const opening = flight.sample(0, position, orientation)
  assert.ok(position.equals(start.eye))
  assert.ok(orientation.angleTo(initial) < 0.00001)
  assert.equal(opening.fov, start.fov)

  const middle = flight.sample(0.47, position, orientation)
  const trajectory = destination.eye.clone().sub(start.eye).normalize()
  const offAxis = position.clone().sub(start.eye).cross(trajectory).length()
  assert.ok(offAxis > 1)
  assert.ok(middle.fov > destination.fov && middle.thrust > 0.8)

  const closing = flight.sample(1, position, orientation)
  const expected = new Vector3(0, 0, -1).applyQuaternion(orientation)
  assert.ok(position.distanceTo(destination.eye) < 0.00001)
  assert.ok(expected.distanceTo(destination.aim.clone().sub(destination.eye).normalize()) < 0.00001)
  assert.equal(closing.fov, destination.fov)
  assert.ok(closing.thrust < 0.00001)
})

test('mobile marker layout keeps two-line labels out of the details panel and viewport margins', () => {
  const bounds: Rect = { left: 9, top: 156, right: 311, bottom: 574 }
  const panel: Rect = { left: 14, top: 440, right: 306, bottom: 565 }
  const first = placeMarker(288, 410, 134, 42, bounds, [panel], true)
  assert.ok(first && first.right <= bounds.right && first.bottom < panel.top)
  const second = placeMarker(286, 410, 131, 31, bounds, [panel, first], true)
  assert.ok(!second || second.bottom + 5 <= first.top || second.top >= first.bottom + 5)
  assert.equal(placeMarker(319, 410, 100, 42, bounds, [], true), undefined)
})
