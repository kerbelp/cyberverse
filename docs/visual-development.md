# Visual development

Cyberverse uses a restrained observatory interface over a procedural 3D scene. Colored spiral galaxies distinguish domains. Category stars, company planets and product moons use the manifest's glyph mapping. Projected labels use actual measured text bounds and avoid the navigation, neighboring labels, and the inspector. On narrow screens they wrap and move to nearby clear space when needed. The details panel opens from a compact preview. Selecting an entity follows a curved first-person path through the same world coordinates. Nearby departure objects stay in view during the flight, and a camera-space particle field grows brighter during acceleration. A brief bank and wider field of view ease back as the camera arrives. Look and movement controls operate from the viewer's position. Orbit remains available in display settings. Source evidence lives in the inspector, alongside the branches and overlap controls that drive the next flight.

The visual pass uses Instrument Serif for the atlas title and Geist for controls and evidence. Stellar surfaces write high-range luminance to the bloom pass. Planets and moons use procedural albedo and shadow, and planets have a separate Fresnel atmosphere. The high bloom threshold preserves the background and surfaces below it.

## References

- [Map of GitHub](https://anvaka.org/map-of-github/) informed the use of stable clusters and navigation from search.
- [100,000 Stars](https://web.dev/case-studies/100000stars) informed the many-layer point field and the shift from an overview to an individual body.
- [Three.js examples](https://threejs.org/examples/) and [React Three Fiber performance guidance](https://r3f.docs.pmnd.rs/advanced/scaling-performance) informed the WebGL techniques and the decision to bound the number of visible objects.

## Agent skills

| Skill | How it applies |
| --- | --- |
| [Three.js Shaders](https://skills.sh/cloudai-x/threejs-skills/threejs-shaders) | Procedural star particles, galaxy dust, nebulae and planetary surfaces |
| [Three.js Post-Processing](https://skills.sh/cloudai-x/threejs-skills/threejs-postprocessing) | Emissive highlights with controlled bloom |
| [Three.js React Three Fiber](https://skills.sh/cloudai-x/threejs-skills/threejs-react-three-fiber) | Camera and renderer composition, draw cost and lifecycle |
| [Anthropic Frontend Design](https://skills.sh/anthropics/skills/frontend-design) | Visual hierarchy, restrained navigation and responsive composition |
| [Vercel Web Design Guidelines](https://skills.sh/vercel-labs/agent-skills/web-design-guidelines) | Focus states, touch targets, contrast and motion review |

To add any of the skills to your agent, use the installation command on its linked page. Browser QA uses [Agent Browser](https://skills.sh/vercel-labs/agent-browser/agent-browser) with an isolated headless session.

## Performance measurements

The synthetic benchmark generates 3,000 companies and 24,000 products in memory. With 27,084 nodes and 48,072 edges, a local run measured 111 ms for validation, 57 ms for indexing and 4.4 ms at the 95th percentile of 30 searches. Run `pnpm benchmark` to repeat the graph measurements.

In a 1440 × 900 headless Chrome preview of a category containing 333 synthetic companies, the median and 95th-percentile intervals over 90 animation frames were both 16.7 ms. The list initially displayed 40 entries, and 15 labels fit on the map without collisions. These measurements describe the local test environment.

To reproduce the synthetic browser fixture, copy `apps/explorer/dist/index.html` and `apps/explorer/dist/assets/` into an empty temporary directory. Run `pnpm benchmark <temporary-directory>`, then serve that directory on loopback and open `/#/synthetic/group-0/group-0-sector-0`. The public build only includes the datasets under `datasets/`.

Particles are batched into Three.js point clouds. The renderer caps nearby bodies and labels, excludes irrelevant edges, and lowers device pixel ratio when startup frames remain slow. The catalog and text remain available while the renderer module loads. When motion is disabled the scene renders on demand.
