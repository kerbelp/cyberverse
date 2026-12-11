import { Component, StrictMode, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Crosshair, Globe2, Layers3,
  List, Minus, Orbit, Plus, Settings2, Share2,
} from 'lucide-react'
import { destinationUrl, Graph } from '@atlas/graph'
import type { Dataset, Destination, Path } from '@atlas/graph'
import { CatalogSearch } from './search.tsx'
import { Inspector, NodeList } from './inspector.tsx'
import { supportsWebGL, useAtlas } from './navigation.ts'
import '@fontsource-variable/geist'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/instrument-serif/latin-400.css'
import './style.css'

const Universe = lazy(() => import('@atlas/renderer'))
type Catalog = { id: string; name: string }[]
type Command = React.ComponentProps<typeof Universe>['navigation']['kind']
const dataUrl = (name: string) => new URL(`${import.meta.env.BASE_URL}data/${name}.json`, location.href)
const cache = new Map<string, Promise<Graph>>()

async function read<T>(name: string): Promise<T> {
  const response = await fetch(dataUrl(name))
  if (!response.ok) throw new Error(`Could not fetch ${name}.`)
  return response.json()
}

function loadDataset(id: string) {
  if (!cache.has(id)) cache.set(id, read<Dataset>(id).then(dataset => new Graph(dataset)).catch(error => {
    cache.delete(id)
    throw error
  }))
  return cache.get(id)!
}

class SceneBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onFailure() }
  render() { return this.state.failed ? null : this.props.children }
}

function Explorer({ graph, catalog, webgl, useList }: {
  graph: Graph; catalog: Catalog; webgl: boolean; useList: () => void;
}) {
  const { destination, motion, coverage, links, map, view, navigate } = useAtlas()
  const pathKey = destination.path.join('/')
  const path = useMemo(() => graph.normalize({ dataset: graph.dataset.id, path: pathKey.split('/').filter(Boolean) }).path,
    [graph, pathKey])
  const current = path.at(-1)
  const node = current ? graph.get(current) : undefined
  const requestedCapability = destination.capability
  const candidates = current ? graph.capabilities(current) : []
  const capability = candidates.some(item => item.id === requestedCapability) ? requestedCapability
    : candidates.find(candidate => path.includes(candidate.id))?.id ?? candidates[0]?.id
  const [feedback, setFeedback] = useState('')
  const [command, setCommand] = useState<{ kind: Command; sequence: number }>({ kind: 'reset', sequence: 0 })
  const websiteTitle = graph.dataset.name
  const [showSettings, setShowSettings] = useState(false)
  const showMap = webgl && map
  const breadcrumb = useRef<HTMLElement>(null)
  useEffect(() => {
    if (breadcrumb.current) breadcrumb.current.scrollLeft = breadcrumb.current.scrollWidth
  }, [pathKey])

  const counts = useMemo(() => {
    const count = new Map<string, number>()
    for (const entity of graph.nodes.values()) count.set(entity.type, (count.get(entity.type) ?? 0) + 1)
    return Object.entries(graph.dataset.display).map(([type, visual]) => ({
      label: visual.plural, count: count.get(type) ?? 0,
    }))
  }, [graph])

  const move = useCallback((next: Path, selected?: string) => {
    navigate({ dataset: graph.dataset.id, path: next, capability: selected })
  }, [graph, navigate])
  const select = (id: string) => move(graph.locate(id, path))
  const issue = useCallback((kind: Command) =>
    setCommand(previous => ({ kind, sequence: previous.sequence + 1 })), [])

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey ||
          (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, button, [contenteditable]'))) return
      const keys: Record<string, Command> = {
        '+': 'in', '=': 'in', '-': 'out', '0': 'reset',
        ArrowLeft: 'pan-left', ArrowRight: 'pan-right',
        ArrowUp: view === 'pilot' ? 'in' : 'pan-up', ArrowDown: view === 'pilot' ? 'out' : 'pan-down',
        ...(view === 'pilot' ? { w: 'in', s: 'out', a: 'pan-left', d: 'pan-right' } as const : {}),
      }
      const command = keys[event.key] ?? keys[event.key.toLowerCase()]
      if (showMap && command) {
        event.preventDefault()
        issue(command)
      } else if (event.key === 'Escape' && path.length) move(path.slice(0, -1))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [showMap, issue, move, path, view])

  async function share() {
    const url = new URL(destinationUrl({ dataset: graph.dataset.id, path, capability }), location.href)
    try {
      await navigator.clipboard.writeText(url.href)
      setFeedback('Link copied')
    } catch {
      setFeedback(url.href)
    }
  }
  useEffect(() => {
    if (!feedback) return
    const timeout = window.setTimeout(() => setFeedback(''), 4500)
    return () => window.clearTimeout(timeout)
  }, [feedback])

  return <main className={`explorer ${node ? 'focused' : 'overview'} ${showMap ? '' : 'list-mode'}`}>
    <div className="vignette" aria-hidden="true" />
    <header className="topbar">
      <button className="brand" onClick={() => move([])} aria-label={`${websiteTitle} home`}>
        <span className="brand-icon"><Orbit size={20} strokeWidth={1.5} /></span>
        <span><strong>{graph.dataset.example ? 'Atlas' : websiteTitle}</strong><small>INTERACTIVE ATLAS</small></span>
      </button>
      <CatalogSearch key={graph.dataset.id} graph={graph} onSelect={select} />
      <div className="top-actions">
        <label className="dataset-control">
          <Layers3 size={15} aria-hidden="true" />
          <select aria-label="Dataset" value={graph.dataset.id}
            onChange={event => navigate({ dataset: event.target.value, path: [] })}>
            {catalog.map(dataset => <option key={dataset.id} value={dataset.id}>{dataset.name}</option>)}
          </select>
          <ChevronDown size={13} aria-hidden="true" />
        </label>
        <div className="settings">
          <button className="icon-button" title="Display settings" aria-label="Display settings"
            aria-expanded={showSettings} onClick={() => setShowSettings(value => !value)}><Settings2 size={17} /></button>
          {showSettings && <div className="settings-menu">
            <label><input type="checkbox" checked={links} onChange={event => useAtlas.setState({ links: event.target.checked })} /> Show relationships</label>
            <label><input type="checkbox" checked={motion} onChange={event => useAtlas.setState({ motion: event.target.checked })} /> Animate the map</label>
            {showMap && <label className="sizing-control">Camera
              <select value={view} onChange={event => useAtlas.setState({ view: event.target.value === 'orbit' ? 'orbit' : 'pilot' })}>
                <option value="pilot">First person</option>
                <option value="orbit">Orbit</option>
              </select>
            </label>}
            {graph.dataset.sizing && <label className="sizing-control">Object size
              <select value={coverage ? 'coverage' : 'equal'} onChange={event => useAtlas.setState({ coverage: event.target.value === 'coverage' })}>
                <option value="equal">Equal</option>
                <option value="coverage">{graph.dataset.sizing.label}</option>
              </select>
            </label>}
          </div>}
        </div>
      </div>
    </header>
    <nav className="breadcrumbs" ref={breadcrumb} aria-label="Current location">
      {path.length > 0 && <button className="icon-button back" aria-label="Up one level" title="Up one level"
        onClick={() => move(path.slice(0, -1))}><ArrowLeft size={15} /></button>}
      <button className="crumb" onClick={() => move([])} aria-current={!path.length ? 'location' : undefined}>
        <Globe2 size={14} /> Universe
      </button>
      {path.map((id, index) => <span className="crumb-wrap" key={id}>
        <ChevronRight size={12} aria-hidden="true" />
        <button className="crumb" aria-current={index === path.length - 1 ? 'location' : undefined}
          onClick={() => move(path.slice(0, index + 1))}>{graph.get(id).shortName ?? graph.get(id).name}</button>
      </span>)}
    </nav>

    {showMap && <div className="universe-map" aria-label="Interactive 3D atlas">
      <SceneBoundary onFailure={useList}><Suspense fallback={<div className="map-loading" role="status">Loading 3D atlas…</div>}>
        <Universe graph={graph} path={path} capability={capability} motion={motion} coverage={coverage} links={links}
          mode={view} navigation={command} onSelect={move} onFailure={useList} />
      </Suspense></SceneBoundary>
    </div>}

    {!node && <section className="intro">
      {graph.dataset.example && <div className="eyebrow">Fictional dataset</div>}
      <h1 id="explorer-heading" tabIndex={-1}>{graph.dataset.overviewTitle}</h1>
      <p>{graph.dataset.overview}</p>
      <button className="primary" onClick={() => move([graph.dataset.roots[0]])}>Start exploring <ArrowRight size={16} /></button>
      <dl className="totals">{counts.map(count => <div key={count.label}>
        <dt>{count.label}</dt><dd>{count.count}</dd>
      </div>)}</dl>
    </section>}

    {!showMap && !node && <aside className="inspector directory" aria-label="Atlas directory">
      <div className="inspector-header">
        <div className="eyebrow"><List size={13} /> Catalog</div>
        <h2>{counts[0]?.label ?? 'Entries'}</h2>
        {!webgl && <p role="status">3D rendering is unavailable. Explore the same atlas in this directory.</p>}
      </div>
      <section><NodeList graph={graph} nodes={graph.children()} onSelect={select} /></section>
    </aside>}
    {node && <Inspector key={node.id} graph={graph} node={node} path={path}
      capability={capability} onSelect={select} onCapability={id => move(path, id)} links={links} coverage={coverage} compactPreview={showMap} />}

    <footer className="map-footer">
      <div className="view-caption">
        <span className="view-rule" />
        {showMap ? <span>
          <span className="pointer-help">{view === 'pilot'
            ? <>Drag to look <i /> Scroll<span className="keyboard-hint"> or WASD</span> to move</>
            : <>Drag to orbit <i /> Scroll to zoom</>}</span>
          <span className="touch-help">{view === 'pilot'
            ? <>Drag to look <i /> Pinch to move</>
            : <>Drag to orbit <i /> Pinch to zoom</>}</span>
        </span> : <span>Catalog view</span>}
        {coverage && <span className="sizing-legend">Size · {graph.dataset.sizing?.label} · Smallest if unknown</span>}
      </div>
      <div className="map-actions">
        {webgl && <button className="icon-button" title={showMap ? 'Catalog view' : '3D view'}
          aria-label={showMap ? 'Catalog view' : '3D view'} onClick={() => useAtlas.setState({ map: !map })}>
          {showMap ? <List size={17} /> : <Orbit size={17} />}
        </button>}
        {showMap && <div className="zoom-controls">
          <button className="icon-button" title={view === 'pilot' ? 'Move closer' : 'Zoom in'} aria-label={view === 'pilot' ? 'Move closer' : 'Zoom in'} onClick={() => issue('in')}><Plus size={17} /></button>
          <button className="icon-button" title={view === 'pilot' ? 'Move back' : 'Zoom out'} aria-label={view === 'pilot' ? 'Move back' : 'Zoom out'} onClick={() => issue('out')}><Minus size={17} /></button>
          <button className="icon-button" title="Recenter map" aria-label="Recenter map" onClick={() => issue('reset')}><Crosshair size={17} /></button>
        </div>}
        <button className="icon-button" title="Copy share link" aria-label="Copy share link" onClick={() => void share()}><Share2 size={16} /></button>
      </div>
    </footer>
    {feedback && <output className="feedback" aria-live="polite">{feedback}</output>}
  </main>
}

function App() {
  const id = useAtlas(state => state.destination.dataset)
  const [catalog, setCatalog] = useState<Catalog>()
  const [graph, setGraph] = useState<Graph>()
  const [error, setError] = useState('')
  const [webgl, setWebgl] = useState(supportsWebGL)
  const useList = useCallback(() => setWebgl(false), [])

  useEffect(() => {
    function restore() { useAtlas.getState().restore() }
    window.addEventListener('popstate', restore)
    window.addEventListener('hashchange', restore)
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = (event: MediaQueryListEvent) => useAtlas.setState({ motion: !event.matches })
    media.addEventListener('change', updateMotion)
    return () => {
      window.removeEventListener('popstate', restore)
      window.removeEventListener('hashchange', restore)
      media.removeEventListener('change', updateMotion)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    read<Catalog>('index').then(value => { if (!cancelled) setCatalog(value) })
      .catch(() => { if (!cancelled) setError('The dataset catalog could not be loaded.') })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!catalog) return
    const entry = catalog.find(item => item.id === id) ?? catalog.find(item => item.id === 'cybersecurity') ?? catalog[0]
    if (!entry) { setError('The dataset catalog is empty.'); return }
    if (entry.id !== id) {
      const destination: Destination = { dataset: entry.id, path: [] }
      history.replaceState({}, '', destinationUrl(destination))
      useAtlas.getState().restore()
    }
    let cancelled = false
    setError('')
    loadDataset(entry.id).then(value => { if (!cancelled) setGraph(value) })
      .catch(() => { if (!cancelled) setError(`Could not load ${entry.name}.`) })
    return () => { cancelled = true }
  }, [catalog, id])

  if (error) return <main className="startup"><h1>{error}</h1><button className="primary" onClick={() => location.reload()}>Try again</button></main>
  if (!catalog || !graph || graph.dataset.id !== id) return <main className="startup" role="status"><Orbit /> Loading atlas…</main>
  return <Explorer key={graph.dataset.id} graph={graph} catalog={catalog} webgl={webgl} useList={useList} />
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
