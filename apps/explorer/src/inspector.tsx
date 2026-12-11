import { useEffect, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, ChevronRight, Crosshair, ChevronDown, ChevronUp } from 'lucide-react'
import type { Graph, GraphNode, Path } from '@atlas/graph'

function References({ ids, graph }: { ids: readonly string[]; graph: Graph }) {
  return <ul className="references">
    {ids.map(id => graph.sources.get(id)).filter(source => source !== undefined).map(source =>
      <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">
        {source.title} <ArrowUpRight size={13} aria-hidden="true" />
      </a>{source.checked && <time dateTime={source.checked}>Checked {source.checked}</time>}</li>)}
  </ul>
}

export function NodeList({ nodes, graph, onSelect }: {
  nodes: GraphNode[]; graph: Graph; onSelect: (id: string) => void;
}) {
  const [limit, setLimit] = useState(40)
  return <><ul className="node-list">
    {nodes.slice(0, limit).map(node => <li key={node.id}><button onClick={() => onSelect(node.id)}>
      <span className="node-dot" style={{ backgroundColor: node.color ?? graph.visual(node).color }} />
      <span>{node.shortName ?? node.name}</span>
      <ChevronRight size={14} aria-hidden="true" />
    </button></li>)}
  </ul>
  {nodes.length > limit && <button className="more-nodes" onClick={() => setLimit(limit + 40)}>
    Show {Math.min(nodes.length - limit, 40)} more
  </button>}
  </>
}

export function Inspector({ graph, node, path, capability, onSelect, onCapability, links, coverage, compactPreview }: {
  graph: Graph; node: GraphNode; path: Path; capability?: string; onSelect: (id: string) => void;
  onCapability: (id: string) => void; links: boolean; coverage: boolean; compactPreview: boolean;
}) {
  const [expanded, setExpanded] = useState(false)
  const children = graph.children(node.id)
  const visual = graph.visual(node)
  const capabilities = graph.capabilities(node.id)
  const related = graph.related(node.id).filter(edge => {
    const other = edge.from === node.id ? edge.to : edge.from
    return !children.some(child => child.id === other)
  })
  const peers = graph.peers(node.id, capability)
  const color = node.color ?? graph.get(path[0]).color ?? visual.color
  const covered = graph.coveredNodes(node)
  const weight = covered.length || null
  const website = node.attributes.website

  useEffect(() => {
    if (!compactPreview) setExpanded(true)
  }, [compactPreview])

  return <aside className={`inspector ${compactPreview && !expanded ? 'inspector-peek' : ''}`} aria-label="Entity details" style={{ '--entity-color': color } as React.CSSProperties}>
    <div className="inspector-header">
      <div className="eyebrow"><Crosshair size={13} /> {visual.label}</div>
      <h1 id="explorer-heading" tabIndex={-1}>{node.shortName ?? node.name}</h1>
      {compactPreview && <button className="inspector-toggle" aria-expanded={expanded} aria-controls="inspector-content"
        onClick={() => setExpanded(value => !value)}>
        Details {expanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
      </button>}
    </div>
    <div id="inspector-content">
      {(node.shortName || node.summary || typeof website === 'string' || (coverage && graph.dataset.sizing?.type === node.type)) && <div className="inspector-summary">
      {node.shortName && <p className="full-name">{node.name}</p>}
      {node.summary && <p>{node.summary}</p>}
      {typeof website === 'string' && /^https?:\/\//.test(website) &&
        <a className="official" href={website} target="_blank" rel="noreferrer">Official site <ArrowUpRight size={13} /></a>}
      {coverage && graph.dataset.sizing?.type === node.type &&
        <p className="meta"><span>{graph.dataset.sizing.label}</span> {weight ?? 'Unknown'}</p>}
      </div>}

    {children.length > 0 && <section>
      <h2>{graph.visual(children[0]).plural} <span>{children.length}</span></h2>
      <NodeList nodes={children} graph={graph} onSelect={onSelect} />
    </section>}
    {links && covered.length > 0 && <section>
      <h2>{graph.dataset.sizing?.label} <span>{covered.length}</span></h2>
      <NodeList nodes={covered} graph={graph} onSelect={onSelect} />
    </section>}
    {capabilities.length > 0 && <section className="overlap">
      <h2>Capability overlap</h2>
      <div className="capabilities" aria-label="Choose a capability">
        {capabilities.map(item => <button key={item.id} aria-pressed={item.id === capability}
          aria-label={`Filter peers by ${item.shortName ?? item.name}`}
          onClick={() => onCapability(item.id)}>{item.shortName ?? item.name}</button>)}
      </div>
      {links && <div aria-live="polite">
        {peers.length ? <ul className="claim-list">
          {peers.map(peer => <li key={peer.node.id}>
            <button className="claim-destination" onClick={() => onSelect(peer.node.id)}>
              {peer.node.name} <ArrowDownRight size={14} />
            </button>
            <details><summary>Shared capability · {peer.status}</summary>
              <p>{peer.reason}</p><References ids={peer.sources} graph={graph} />
            </details>
          </li>)}
        </ul> : <p className="empty">No other catalog entries share this capability.</p>}
      </div>}
    </section>}
    {links && related.length > 0 && <section>
      <h2>Relationships <span>{related.length}</span></h2>
      <ul className="claim-list">
        {related.map(edge => {
          const incoming = edge.to === node.id
          const other = graph.get(incoming ? edge.from : edge.to)
          return <li key={`${edge.from}/${edge.type}/${edge.to}`}>
            <button className="claim-destination" onClick={() => onSelect(other.id)}>
              {other.shortName ?? other.name} <ArrowDownRight size={14} />
            </button>
            <details>
              <summary>{graph.dataset.edgeTypes[edge.type]}{incoming ? ' ←' : ''} · {edge.status}</summary>
              <p>{edge.reason}</p><References ids={edge.sources} graph={graph} />
            </details>
          </li>
        })}
      </ul>
    </section>}
    {node.sources.length > 0 && <section><h2>Sources</h2><References ids={node.sources} graph={graph} /></section>}
    </div>
  </aside>
}
