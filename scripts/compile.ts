import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { compileDirectory } from '@atlas/dataset/compiler'

const output = 'apps/explorer/public/data'
await mkdir(output, { recursive: true })
const metadata = []
for (const directory of (await readdir('datasets', { withFileTypes: true })).filter(item => item.isDirectory())) {
  const data = await compileDirectory(join('datasets', directory.name))
  if (data.id !== directory.name) throw new Error(`Dataset ID must match directory ${directory.name}`)
  await writeFile(join(output, `${data.id}.json`), JSON.stringify(data))
  metadata.push({ id: data.id, name: data.name })
  console.log(`${data.name}: ${data.nodes.length} nodes, ${data.edges.length} edges`)
}
await writeFile(join(output, 'index.json'), JSON.stringify(metadata))
