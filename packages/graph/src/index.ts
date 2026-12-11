import type { Dataset, Edge, GraphNode, Source, Visual } from '@atlas/dataset'

export type { Dataset, Edge, GraphNode, Source, Visual }
export type Path = readonly string[]
export type Destination = { dataset: string; path: Path; capability?: string }

export function readDestination(hash: string, fallback = ''): Destination {
  const [route, query] = hash.replace(/^#\/?/, '').split('?')
  const [dataset, ...path] = route.split('/').filter(Boolean)
  const capability = new URLSearchParams(query).get('cap') ?? undefined
  return { dataset: dataset || fallback, path, capability }
}

export function destinationUrl({ dataset, path, capability }: Destination) {
  const route = [dataset, ...path].join('/')
  return `#/${route}${capability ? `?cap=${encodeURIComponent(capability)}` : ''}`
}

export class Graph {
  readonly nodes: Map<string, GraphNode>
  readonly sources: Map<string, Source>
  readonly incoming = new Map<string, Edge[]>()
  readonly outgoing = new Map<string, Edge[]>()
  readonly paths = new Map<string, Path>()
  private readonly families = new Map<string, GraphNode[]>()
  private readonly searchIndex: { node: GraphNode; terms: string[] }[]

  constructor(readonly dataset: Dataset) {
    this.nodes = new Map(dataset.nodes.map(node => [node.id, node]))
    this.sources = new Map(dataset.sources.map(source => [source.id, source]))
    for (const edge of dataset.edges) {
      if (!this.outgoing.has(edge.from)) this.outgoing.set(edge.from, [])
      if (!this.incoming.has(edge.to)) this.incoming.set(edge.to, [])
      this.outgoing.get(edge.from)?.push(edge)
      this.incoming.get(edge.to)?.push(edge)
    }
    const pending: Path[] = this.children().map(node => [node.id])
    for (let index = 0; index < pending.length; index++) {
      const path = pending[index]
      const id = path.at(-1)!
      if (this.paths.has(id)) continue
      this.paths.set(id, path)
      for (const child of this.children(id)) pending.push([...path, child.id])
    }
    this.searchIndex = dataset.nodes.map(node => ({
      node,
      terms: [node.name, node.shortName ?? '', ...node.aliases, node.id].map(term => term.toLowerCase()),
    }))
  }

  get(id: string) {
    return this.nodes.get(id)!
  }

  children(parent?: string): GraphNode[] {
    if (!parent) return this.dataset.roots.map(id => this.get(id))
    const cached = this.families.get(parent)
    if (cached) return cached
    const children = new Map<string, GraphNode>()
    for (const rule of this.dataset.placements) {
      if (this.get(parent).type !== rule.parent) continue
      const adjacent = this.follow(parent, rule.edge, rule.direction)
      const via = rule.via
      const ids = via ? adjacent.flatMap(id => this.follow(id, via.edge, via.direction)) : adjacent
      for (const id of ids) {
        const child = this.get(id)
        if (child.type === rule.child) children.set(child.id, child)
      }
    }
    const family = [...children.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'))
    this.families.set(parent, family)
    return family
  }

  follow(id: string, type: string, direction: 'incoming' | 'outgoing' = 'outgoing') {
    const edges = direction === 'incoming' ? this.incoming.get(id) : this.outgoing.get(id)
    return (edges ?? []).filter(edge => edge.type === type)
      .map(edge => direction === 'incoming' ? edge.from : edge.to)
  }

  normalize(destination: Destination): Destination {
    const path: string[] = []
    for (const id of destination.path) {
      if (!this.children(path.at(-1)).some(node => node.id === id)) break
      path.push(id)
    }
    const active = path.at(-1)
    const capability = destination.capability
    return {
      dataset: this.dataset.id,
      path,
      capability: active && capability && this.capabilities(active).some(node => node.id === capability)
        ? capability : undefined,
    }
  }

  locate(id: string, current: Path): Path {
    const ancestor = current.indexOf(id)
    if (ancestor >= 0) return current.slice(0, ancestor + 1)
    for (let depth = current.length; depth > 0; depth--) {
      const parent = current[depth - 1]
      if (this.children(parent).some(node => node.id === id)) return [...current.slice(0, depth), id]
    }
    return this.paths.get(id) ?? []
  }

  visual(node: GraphNode): Visual {
    return this.dataset.display[node.type]
  }

  related(id: string) {
    return [...(this.outgoing.get(id) ?? []), ...(this.incoming.get(id) ?? [])]
  }

  capabilities(id: string) {
    const config = this.dataset.overlap
    if (!config || this.get(id).type !== config.entity) return []
    return this.follow(id, config.edge).map(value => this.get(value))
      .filter(node => node.type === config.capability)
  }

  peers(id: string, capability?: string) {
    const config = this.dataset.overlap
    if (!config || !capability || !this.capabilities(id).some(node => node.id === capability)) return []
    const ownClaim = (this.outgoing.get(id) ?? []).find(edge => edge.type === config.edge && edge.to === capability)!
    return (this.incoming.get(capability) ?? [])
      .filter(edge => edge.from !== id && edge.type === config.edge && this.get(edge.from).type === config.entity)
      .map(edge => ({
        node: this.get(edge.from),
        reason: `These entries share ${this.get(capability).shortName ?? this.get(capability).name}.`,
        sources: [...new Set([...ownClaim.sources, ...edge.sources])],
        status: this.dataset.example ? 'illustrative' : 'inferred',
      }))
      .sort((a, b) => a.node.name.localeCompare(b.node.name, 'en'))
  }

  coveredNodes(node: GraphNode) {
    const metric = this.dataset.sizing
    if (!metric || node.type !== metric.type) return []
    const via = metric.via
    const adjacent = this.follow(node.id, metric.edge, via ? 'incoming' : 'outgoing')
    const covered = via ? adjacent.flatMap(id => this.follow(id, via)) : adjacent
    return [...new Set(covered)].map(id => this.get(id)).sort((a, b) => a.name.localeCompare(b.name, 'en'))
  }

  coverage(node: GraphNode) {
    return this.coveredNodes(node).length || null
  }

  search(query: string, limit = 8) {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return []
    const tokens = normalized.split(/\s+/)
    return this.searchIndex.flatMap(({ node, terms }) => {
      if (!tokens.every(token => terms.some(term => term.includes(token)))) return []
      const score = terms.includes(normalized) ? 0 : terms.some(term => term.startsWith(normalized)) ? 1 : 2
      return [{ node, score }]
    }).sort((a, b) => a.score - b.score || a.node.name.localeCompare(b.node.name, 'en'))
      .slice(0, limit).map(match => match.node)
  }
}
