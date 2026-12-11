import { useEffect, useId, useRef, useState } from 'react'
import { ArrowDownRight, Search, X } from 'lucide-react'
import type { Graph } from '@atlas/graph'

export function CatalogSearch({ graph, onSelect }: { graph: Graph; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const group = useRef<HTMLDivElement>(null)
  const resultsId = useId()
  const results = graph.search(query)
  const visible = open && !!query.trim()

  function select(id: string) {
    onSelect(id)
    setQuery('')
    setOpen(false)
    input.current?.blur()
    document.querySelector<HTMLElement>('#explorer-heading')?.focus()
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      const editing = event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')
      if (((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') ||
          (!editing && event.key === '/')) {
        event.preventDefault()
        input.current?.focus()
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])

  return <div className="search" ref={group} onBlur={event => {
    if (!group.current?.contains(event.relatedTarget)) setOpen(false)
  }}>
    <div className="search-field">
      <Search size={16} aria-hidden="true" />
      <input ref={input} type="text" role="combobox" autoComplete="off" spellCheck={false}
        value={query} aria-label="Search the atlas" aria-autocomplete="list" aria-expanded={visible}
        aria-controls={visible ? resultsId : undefined}
        aria-activedescendant={visible && results[active] ? `${resultsId}-${active}` : undefined}
        placeholder="Search the atlas…" onFocus={() => setOpen(true)}
        onChange={event => { setQuery(event.target.value); setActive(0); setOpen(true) }}
        onKeyDown={event => {
          if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); return }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (results.length) setActive((active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
            setOpen(true)
          }
          if (event.key === 'Enter' && visible && results[active]) { event.preventDefault(); select(results[active].id) }
        }} />
      {query ? <button type="button" aria-label="Clear search" className="clear-search"
        onClick={() => { setQuery(''); setActive(0); input.current?.focus() }}><X size={14} /></button> :
        <kbd className="shortcut">/</kbd>}
    </div>
    {visible && <div className="search-results">
      {results.length ? <ul id={resultsId} role="listbox" aria-label="Search results">
        {results.map((node, index) => <li key={node.id} role="option" id={`${resultsId}-${index}`}
          aria-selected={index === active} onMouseMove={() => setActive(index)}
          onMouseDown={event => event.preventDefault()} onClick={() => select(node.id)}>
          <span><strong>{node.name}</strong><small>{graph.visual(node).label}</small></span>
          <ArrowDownRight size={15} aria-hidden="true" />
        </li>)}
      </ul> : <p id={resultsId} role="status">No matches for “{query}”.</p>}
    </div>}
  </div>
}
