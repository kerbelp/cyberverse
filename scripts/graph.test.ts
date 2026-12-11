import assert from 'node:assert/strict'
import test from 'node:test'
import { compileDirectory, validateDataset } from '@atlas/dataset/compiler'
import { destinationUrl, Graph, readDestination } from '@atlas/graph'
import { trace } from '../packages/renderer/src/layout.ts'

const data = await compileDirectory('datasets/cybersecurity')
const graph = new Graph(data)

test('the compiler validates both datasets and finds all canonical nodes', async () => {
  for (const dataset of ['cybersecurity', 'example-biotechnology']) {
    const compiled = await compileDirectory(`datasets/${dataset}`)
    assert.equal(compiled.version, 1)
    assert.equal(new Graph(compiled).paths.size, compiled.nodes.length)
  }
})

test('rejects duplicate ids, bad references, unsupported types and absent evidence', () => {
  assert.throws(() => validateDataset({ ...data, nodes: [...data.nodes, data.nodes[0]] }), /Duplicate node/)
  assert.throws(() => validateDataset({ ...data, edges: [{ ...data.edges[0], to: 'unknown' }, ...data.edges.slice(1)] }), /Missing endpoint/)
  assert.throws(() => validateDataset({ ...data, edges: [{ ...data.edges[0], type: 'unknown' }, ...data.edges.slice(1)] }), /Unknown edge type/)
  assert.throws(() => validateDataset({ ...data, edges: [{ ...data.edges[0], sources: [] }, ...data.edges.slice(1)] }), /Missing evidence/)
})

test('rejects negative metrics, inaccessible entities and presentation cycles', () => {
  const node = data.nodes[0]
  assert.throws(() => validateDataset({ ...data, nodes: [{ ...node, metrics: { revenue: { value: -2, unit: 'USD' } } }, ...data.nodes.slice(1)] }))
  assert.throws(() => validateDataset({ ...data, nodes: [...data.nodes, { ...node, id: 'orphan' }] }), /Unreachable node/)
  assert.throws(() => validateDataset({
    ...data, placements: [...data.placements, { parent: 'product', child: 'domain', edge: 'provides', direction: 'outgoing' }],
  }), /Presentation cycle/)
})

test('contextual copies of Palo Alto Networks resolve to one canonical entity', () => {
  const first = graph.children('aspm').find(node => node.id === 'palo-alto-networks')
  const second = graph.children('cnapp').find(node => node.id === 'palo-alto-networks')
  assert.ok(first)
  assert.equal(first, second)
  assert.ok(graph.coverage(first)! > 1)
  const fromCloud = ['cloud-security', 'cnapp']
  assert.deepEqual(graph.locate(first.id, fromCloud), [...fromCloud, first.id])
})

test('a product deep link preserves placement and capability without changing the camera target', () => {
  const path = ['application-security', 'aspm', 'palo-alto-networks', 'cortex-cloud']
  const destination = { dataset: data.id, path, capability: 'cnapp' }
  assert.deepEqual(graph.normalize(readDestination(destinationUrl(destination))), destination)
  assert.deepEqual(trace(graph, path), trace(graph, [...path]))
  assert.deepEqual(graph.normalize({ ...destination, path: ['application-security', 'cnapp'] }).path, ['application-security'])
  assert.equal(graph.normalize({ ...destination, capability: 'unknown' }).capability, undefined)
})

test('Cortex Cloud shows distinct evidence-backed peers for ASPM and CNAPP', () => {
  const aspm = graph.peers('cortex-cloud', 'aspm')
  const cnapp = graph.peers('cortex-cloud', 'cnapp')
  assert.ok(aspm.some(peer => peer.node.id === 'cycode-aspm'))
  assert.ok(cnapp.some(peer => peer.node.id === 'wiz-cloud'))
  assert.ok(cnapp.some(peer => peer.node.id === 'defender-for-cloud'))
  assert.ok(!cnapp.some(peer => peer.node.id === 'cycode-aspm'))
  for (const peer of [...aspm, ...cnapp]) {
    assert.equal(peer.status, 'inferred')
    assert.ok(peer.sources.every(source => graph.sources.has(source)))
  }
})

test('search supports full names, acronyms and historical names', () => {
  assert.equal(graph.search('ASPM')[0].id, 'aspm')
  assert.equal(graph.search('Cortex Cloud')[0].id, 'cortex-cloud')
  assert.equal(graph.search('Firewall for AI')[0].id, 'firewall-for-ai')
})
