# Architecture

Cyberverse is the first dataset for Atlas, a static graph explorer. The dependency chain is YAML → compiler → versioned JSON → graph index → renderer and browser interface. Atlas receives a validated dataset and contains no industry rules.

- `packages/dataset` defines and compiles contributor-authored graph data with Zod and YAML. It validates type references, source references, presentation paths, required evidence, and metric values.
- `packages/graph` indexes canonical entities, display placements, adjacent relationships, capabilities, and search terms. Placements identify a node in context. An entity in two systems shares one canonical node and one record of its facts.
- `packages/renderer` assigns stable local coordinates to placements and maps dataset-supplied glyphs to Three.js geometry. It renders the current family and relevant links, keeping draw cost independent of the full graph size.
- `apps/explorer` owns URLs, keyboard and pointer interaction, WebGL capability detection, the accessible list view, and the information panel. A hash URL encodes dataset, placement, and active capability. It works on a static host.
- `datasets` holds the authoritative inputs. Build copies portable JSON artifacts to `/data/`. Loading is per dataset. Local graph lookups are indexed; ranked search uses a synchronous string scan with a fixed result limit.

## Implementation plan and roadmap

1. Validate a generic graph and compile sourced records. Test bad references, duplicate IDs, and invalid weights.
2. Establish the universe view and continuous flights between nested placements. Add procedural galaxy particles, a deep field, readable labels and a low-motion path.
3. Connect search, history, breadcrumbs, relationships and the product capability switcher. Offer a usable list view for touch, keyboard, and WebGL failures.
4. Expand the source-reviewed sample and verify the same app with the fictional biotechnology dataset. Benchmark a synthetic high-cardinality graph and exercise desktop and mobile journeys.
5. After the MVP, consider additional graph domains, public API, custom datasets, comparisons, alternative themes, community tooling, and historical playback. Temporal metadata is already supported by the schema.

The intended public hostname is `cyberverse.pavelkerbel.com`. The build is host-independent.
