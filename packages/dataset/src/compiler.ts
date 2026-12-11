import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'yaml'
import { datasetSchema, type Dataset } from './schema.ts'

export function validateDataset(input: unknown): Dataset {
  const data = datasetSchema.parse(input)
  const errors: string[] = []

  function index<T extends { id: string }>(records: T[], kind: string) {
    const items = new Map<string, T>()
    for (const record of records) {
      if (items.has(record.id)) errors.push(`Duplicate ${kind}: ${record.id}`)
      items.set(record.id, record)
    }
    return items
  }

  const nodes = index(data.nodes, 'node')
  const sources = index(data.sources, 'source')
  const seenEdges = new Set<string>()
  const incoming = new Map<string, typeof data.edges>()
  const outgoing = new Map<string, typeof data.edges>()
  const knownType = (type: string) => Object.hasOwn(data.display, type)
  const knownEdgeType = (type: string) => Object.hasOwn(data.edgeTypes, type)

  for (const node of data.nodes) {
    if (!knownType(node.type)) errors.push(`Unknown node type: ${node.type}`)
    for (const source of [...node.sources, ...Object.values(node.metrics).flatMap(metric => metric.source ?? [])]) {
      if (!sources.has(source)) errors.push(`Unknown source ${source} on ${node.id}`)
    }
  }
  for (const edge of data.edges) {
    const key = `${edge.from}/${edge.type}/${edge.to}`
    if (seenEdges.has(key)) errors.push(`Duplicate edge: ${key}`)
    seenEdges.add(key)
    if (!nodes.has(edge.from) || !nodes.has(edge.to)) errors.push(`Missing endpoint: ${key}`)
    if (!knownEdgeType(edge.type)) errors.push(`Unknown edge type: ${edge.type}`)
    if (edge.status === 'illustrative' && !data.example) errors.push(`Illustrative edge in a factual dataset: ${key}`)
    if (edge.status !== 'illustrative' && !edge.sources.length) errors.push(`Missing evidence: ${key}`)
    for (const source of edge.sources) if (!sources.has(source)) errors.push(`Unknown source ${source} on ${key}`)
    if (!incoming.has(edge.to)) incoming.set(edge.to, [])
    if (!outgoing.has(edge.from)) outgoing.set(edge.from, [])
    incoming.get(edge.to)?.push(edge)
    outgoing.get(edge.from)?.push(edge)
  }

  const rootSet = new Set(data.roots)
  if (rootSet.size !== data.roots.length) errors.push('Duplicate root')
  for (const root of rootSet) if (!nodes.has(root)) errors.push(`Missing root: ${root}`)

  const childTypes = new Map<string, string[]>()
  for (const rule of data.placements) {
    if (!knownType(rule.parent) || !knownType(rule.child) ||
        !knownEdgeType(rule.edge) || (rule.via && !knownEdgeType(rule.via.edge))) {
      errors.push(`Invalid presentation rule: ${rule.parent} → ${rule.child}`)
    }
    childTypes.set(rule.parent, [...(childTypes.get(rule.parent) ?? []), rule.child])
  }
  const checkedTypes = new Set<string>()
  function checkDepth(type: string, ancestors: Set<string>) {
    if (ancestors.has(type)) {
      errors.push(`Presentation cycle involving ${type}`)
      return
    }
    if (checkedTypes.has(type)) return
    const branch = new Set([...ancestors, type])
    for (const child of childTypes.get(type) ?? []) checkDepth(child, branch)
    checkedTypes.add(type)
  }
  for (const type of childTypes.keys()) checkDepth(type, new Set())

  if (data.overlap && (!knownType(data.overlap.entity) || !knownType(data.overlap.capability) ||
      !knownEdgeType(data.overlap.edge))) errors.push('Invalid overlap configuration')
  if (data.sizing && (!knownType(data.sizing.type) || !knownEdgeType(data.sizing.edge) ||
      (data.sizing.via && !knownEdgeType(data.sizing.via)))) errors.push('Invalid sizing configuration')

  const visible = new Set<string>()
  const queue = [...data.roots]
  const follow = (node: string, type: string, direction: 'incoming' | 'outgoing') =>
    (direction === 'outgoing' ? outgoing : incoming).get(node)
      ?.filter(edge => edge.type === type)
      .map(edge => direction === 'outgoing' ? edge.to : edge.from) ?? []

  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]
    if (visible.has(current)) continue
    visible.add(current)
    for (const rule of data.placements) {
      if (nodes.get(current)?.type !== rule.parent) continue
      const related = follow(current, rule.edge, rule.direction)
      const children = rule.via
        ? related.flatMap(node => follow(node, rule.via!.edge, rule.via!.direction))
        : related
      for (const child of children) if (nodes.get(child)?.type === rule.child) queue.push(child)
    }
  }
  for (const node of data.nodes) if (!visible.has(node.id)) errors.push(`Unreachable node: ${node.id}`)
  if (errors.length) throw new Error(errors.join('\n'))
  return data
}

export async function compileDirectory(directory: string) {
  const manifest = parse(await readFile(join(directory, 'manifest.yaml'), 'utf8'))
  const records: Record<'nodes' | 'edges' | 'sources', unknown[]> = { nodes: [], edges: [], sources: [] }
  const files = (await readdir(directory, { recursive: true }))
    .filter(file => file !== 'manifest.yaml' && /\.ya?ml$/.test(file)).sort()
  for (const file of files) {
    const input = parse(await readFile(join(directory, file), 'utf8'))
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error(`Invalid file: ${file}`)
    for (const [key, value] of Object.entries(input)) {
      if (!Object.hasOwn(records, key) || !Array.isArray(value)) throw new Error(`Invalid ${key} in ${file}`)
      records[key as keyof typeof records].push(...value)
    }
  }
  return validateDataset({ ...manifest, ...records })
}
