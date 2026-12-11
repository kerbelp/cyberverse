import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Graph } from '@atlas/graph'
import type { Dataset, Edge, GraphNode } from '@atlas/graph'
import { validateDataset } from '@atlas/dataset/compiler'

const companies = 3000
const productsPerCompany = 8
const nodes: GraphNode[] = []
const edges: Edge[] = []
const node = (id: string, type: string, name: string) =>
  nodes.push({ id, type, name, aliases: [], attributes: {}, metrics: {}, sources: [] })
const connect = (from: string, to: string, type: string) =>
  edges.push({ from, to, type, reason: 'Synthetic performance test.', status: 'illustrative', sources: [] })

const roots = Array.from({ length: 12 }, (_, index) => `group-${index}`)
for (const root of roots) {
  node(root, 'group', root)
  for (let index = 0; index < 6; index++) {
    node(`${root}-sector-${index}`, 'sector', `${root} sector ${index}`)
    connect(`${root}-sector-${index}`, root, 'in-group')
  }
}
for (let index = 0; index < companies; index++) {
  const id = `company-${index}`
  node(id, 'company', `Synthetic Company ${index}`)
  for (let child = 0; child < productsPerCompany; child++) {
    const product = `${id}-product-${child}`
    node(product, 'product', `Synthetic Product ${index} ${child}`)
    connect(product, id, 'made-by')
    const group = roots[(index + child) % roots.length]
    connect(product, `${group}-sector-${(Math.floor(index / 12) + child * 7) % 6}`, 'covers')
  }
}

const input: Dataset = {
  id: 'synthetic', name: 'Synthetic benchmark', overviewTitle: 'Synthetic benchmark',
  overview: 'Generated for performance measurement.', example: true, version: 1, roots, nodes, edges, sources: [],
  display: {
    group: { label: 'Group', plural: 'Groups', glyph: 'galaxy', color: '#abcdef' },
    sector: { label: 'Sector', plural: 'Sectors', glyph: 'star', color: '#abcdef' },
    company: { label: 'Company', plural: 'Companies', glyph: 'planet', color: '#abcdef' },
    product: { label: 'Product', plural: 'Products', glyph: 'moon', color: '#abcdef' },
  },
  edgeTypes: { 'in-group': 'In group', 'made-by': 'Made by', covers: 'Covers' },
  placements: [
    { parent: 'group', child: 'sector', edge: 'in-group', direction: 'incoming' },
    { parent: 'sector', child: 'company', edge: 'covers', direction: 'incoming', via: { edge: 'made-by', direction: 'outgoing' } },
    { parent: 'company', child: 'product', edge: 'made-by', direction: 'incoming' },
  ],
  overlap: { entity: 'product', capability: 'sector', edge: 'covers' },
}

const start = performance.now()
const data = validateDataset(input)
const compiled = performance.now()
const graph = new Graph(data)
const indexed = performance.now()
const times = Array.from({ length: 30 }, (_, index) => {
  const before = performance.now()
  graph.search(`Synthetic Product ${170 + index}`)
  return performance.now() - before
}).sort((a, b) => a - b)
const round = (time: number) => Math.round(time * 10) / 10
console.log(JSON.stringify({
  nodes: nodes.length, edges: edges.length,
  jsonMiB: round(Buffer.byteLength(JSON.stringify(data)) / 1024 ** 2),
  validationMs: round(compiled - start),
  indexingMs: round(indexed - compiled),
  searchP50Ms: round(times[Math.floor(times.length * 0.5)]),
  searchP95Ms: round(times[Math.floor(times.length * 0.95)]),
}, null, 2))

const output = process.argv[2]
if (output) {
  const fixtureDirectory = join(output, 'data')
  await mkdir(fixtureDirectory, { recursive: true })
  await writeFile(join(fixtureDirectory, 'synthetic.json'), JSON.stringify(data), { flag: 'wx' })
  await writeFile(join(fixtureDirectory, 'index.json'), JSON.stringify([{ id: data.id, name: data.name }]), { flag: 'wx' })
  console.log(`Synthetic fixture written to ${fixtureDirectory}`)
}
