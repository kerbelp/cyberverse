import { destinationUrl, readDestination } from '@atlas/graph'
import type { Destination } from '@atlas/graph'
import { create } from 'zustand'

const initialMotion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface State {
  destination: Destination
  motion: boolean
  coverage: boolean
  links: boolean
  map: boolean
  view: 'pilot' | 'orbit'
  navigate: (destination: Destination) => void
  restore: () => void
}

export const useAtlas = create<State>(set => ({
  destination: readDestination(location.hash, 'cybersecurity'),
  motion: initialMotion,
  coverage: false,
  links: true,
  map: true,
  view: 'pilot',
  navigate: destination => {
    const hash = destinationUrl(destination)
    if (location.hash !== hash) history.pushState({}, '', hash)
    set({ destination })
  },
  restore: () => set({ destination: readDestination(location.hash, 'cybersecurity') }),
}))

export function supportsWebGL() {
  try {
    const context = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: false })
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!context
  } catch {
    return false
  }
}
