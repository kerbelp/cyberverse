import type { Graph, GraphNode, Path } from '@atlas/graph'

export type Point = [number, number, number]
export const levelScale = (depth: number) => 0.235 ** depth

export function seed(key: string) {
  let hash = 2166136261
  for (const character of key) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619)
  return hash >>> 0
}

export function random(key: string) {
  let state = seed(key)
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export interface Placement {
  node: GraphNode
  path: string[]
  position: Point
}

const goldenAngle = Math.PI * (3 - Math.sqrt(5))

export function family(graph: Graph, path: Path, center: Point, nodes = graph.children(path.at(-1))): Placement[] {
  const scale = levelScale(path.length)
  const count = nodes.length
  return nodes.map((node, index) => {
    const radius = count <= 7 ? 16 : 11 + 15 * Math.sqrt((index + 1) / count)
    const angle = count <= 7 ? (index / count) * Math.PI * 2 + 0.44 : index * goldenAngle + 0.44
    const offset: Point = node.position ?? [
      Math.cos(angle) * radius * (path.length ? 1.38 : 1.55),
      Math.sin(angle) * radius * (path.length ? 0.78 : 0.77),
      ((seed(node.id) % 655) / 655 - 0.5) * 9,
    ]
    return {
      node,
      path: [...path, node.id],
      position: [center[0] + offset[0] * scale, center[1] + offset[1] * scale, center[2] + offset[2] * scale],
    }
  })
}

export function trace(graph: Graph, path: Path): Placement[] {
  const result: Placement[] = []
  for (const id of path) {
    const parent = result.at(-1)
    const placement = family(graph, parent?.path ?? [], parent?.position ?? [0, 0, 0]).find(item => item.node.id === id)
    if (!placement) break
    result.push(placement)
  }
  return result
}

export function orbitOffset(position: Point, center: Point, seconds: number, phase: number): Point {
  const angle = Math.sin(seconds * 0.16 + phase) * 0.018
  const dx = position[0] - center[0]
  const dy = (position[1] - center[1]) * 1.55
  const x = dx * Math.cos(angle) - dy * Math.sin(angle)
  const y = dx * Math.sin(angle) + dy * Math.cos(angle)
  return [center[0] + x, center[1] + y / 1.55, position[2]]
}
