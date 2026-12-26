import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { courses, sakura, EDGE } from '../src/course.js'
import { sky } from '../src/graphics/sky.js'
import { shrineLayout } from '../src/graphics/sakura.js'
import { torii, lantern } from '../src/graphics/shrine.js'
import { cherry } from '../src/graphics/cherry.js'

// The lower headlands are built in global coordinates and pass under hairpins.
// Check the actual triangles, including the spaces between height samples.
for (const course of courses)
  test(course.name + ' scenery stays clear of both lanes all the way to the finish', () => {
    const { road, length: LENGTH } = course
    const scene = new T.Scene()
    sky(scene, null, { value: 0 }, course)
    scene.updateMatrixWorld()
    const clearance = 2
    const bounds = Array.from({ length: LENGTH + 1 }, (_, s) => ({
      left: road(s, -EDGE),
      mid: road(s),
      right: road(s, EDGE),
    }))
    const ray = new T.Ray(new T.Vector3(), new T.Vector3(0, -1, 0))
    const vertices = [new T.Vector3(), new T.Vector3(), new T.Vector3()]
    const hit = new T.Vector3()
    let checks = 0
    scene.traverse((mesh) => {
      if (!mesh.isMesh || mesh.material.depthWrite === false) return
      const {
        index,
        attributes: { position },
      } = mesh.geometry
      if (!index) return
      for (let i = 0; i < index.count; i += 3) {
        for (let j = 0; j < 3; j++)
          vertices[j].fromBufferAttribute(position, index.getX(i + j)).applyMatrix4(mesh.matrixWorld)
        const [a, b, c] = vertices
        const minZ = Math.min(a.z, b.z, c.z) - EDGE
        const maxZ = Math.max(a.z, b.z, c.z) + EDGE
        if (minZ > bounds[0].mid.z || maxZ < bounds[LENGTH].mid.z) continue
        let lo = 0,
          hi = LENGTH
        while (lo < hi) {
          const mid = (lo + hi) >> 1
          if (bounds[mid].mid.z <= maxZ) hi = mid
          else lo = mid + 1
        }
        const high = Math.max(a.y, b.y, c.y)
        const minX = Math.min(a.x, b.x, c.x) - EDGE
        const maxX = Math.max(a.x, b.x, c.x) + EDGE
        for (let s = lo; s <= LENGTH && bounds[s].mid.z >= minZ; s++) {
          const { left, mid, right } = bounds[s]
          if (mid.x < minX || mid.x > maxX) continue
          checks++
          if (high < mid.y - clearance - 1) continue
          for (const p of [left, mid, right]) {
            ray.origin.set(p.x, 1000, p.z)
            if (ray.intersectTriangle(a, b, c, false, hit))
              assert.ok(hit.y < p.y - clearance, 'Scenery pokes through the road at ' + s + ' m')
          }
        }
      }
    })
    assert.ok(checks > LENGTH)
  })

test('Sakura Ridge leaves room to jump under the gates and cherry branches', () => {
  const { portals, lamps, grove } = shrineLayout(sakura)
  const point = new T.Vector3()
  function check(geometry, placements) {
    const { position } = geometry.attributes
    for (const { s, matrix } of placements) {
      const center = sakura.road(s)
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(matrix)
        // Project the vertex back onto the curved, banked track. Allow a
        // little overhang for the rider's shoulders at the rail.
        const along =
          (point.x - center.x) * Math.sin(center.heading) - (point.z - center.z) * Math.cos(center.heading)
        const d = s + along
        const p = sakura.road(d)
        const x = (point.x - p.x) * Math.cos(p.heading) + (point.z - p.z) * Math.sin(p.heading)
        if (Math.abs(x) > EDGE + 0.24) continue
        const clearance = point.y - (p.y + x * p.bank)
        const ramp = sakura.ramps.some(([lip]) => d > lip && d < lip + 65)
        assert.ok(clearance >= (ramp ? 6 : 3.1), 'Low overhead scenery at ' + d + ' m')
      }
    }
  }
  assert.ok(portals.length && lamps.length && grove.every(({ trees }) => trees.length))
  check(torii(), portals)
  check(lantern(), lamps)
  for (const { seed, trees } of grove) check(cherry(seed).trunk, trees)
})
