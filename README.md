# Cyberverse

Cyberverse is an interactive 3D atlas of the cybersecurity ecosystem. Fly from domains to categories, discover companies and their products, and follow the evidence behind relationships. Atlas, the renderer and graph engine, reads its hierarchy and display rules from the dataset.

![Cyberverse universe view with nine selectable galaxies](docs/screenshots/universe.png)

| A domain with its categories | Cortex Cloud with its CNAPP peers |
| --- | --- |
| ![Application Security](docs/screenshots/application-security.png) | ![Cortex Cloud capability overlap](docs/screenshots/capability-overlap.png) |

[View a first-person flight](docs/screenshots/flight.png) · [View a planet on mobile](docs/screenshots/mobile-planet.png)

## Run locally

Use Node.js 22.12 or newer and pnpm 12.

```sh
cd cyberverse
pnpm install --frozen-lockfile
pnpm dev
```

Open the loopback URL printed by Vite. Try **Application Security → ASPM → Palo Alto Networks → Cortex Cloud**, then switch from **ASPM** to **CNAPP**. The peer list and connecting bodies change while Cortex Cloud stays in view. Use the dataset selector to try the fictional biotechnology example with the same engine.

Press **/** or **Cmd/Ctrl+K** to search, use arrow keys to move through suggestions, and press **Enter** to fly to the result. The first-person camera banks into destinations and settles into an approach view. Drag to look around, scroll or pinch to move, and use **WASD** or the arrow keys to move with the keyboard. Choose **Orbit** in display settings for an overview you can rotate. On narrow screens, tap **Details** to open the entity panel. Breadcrumbs, browser history, the copy-link control, and the catalog view all follow the same current location. Display settings include relationship visibility, object sizing, and an animation toggle. The explorer uses a catalog when WebGL2 is unavailable.

## Build and verify

```sh
pnpm data
pnpm test
pnpm build
pnpm benchmark
```

The static build is written to `apps/explorer/dist/`. GitHub Actions publishes the `main` branch to [cyberverse.pavelkerbel.com](https://cyberverse.pavelkerbel.com/) using GitHub Pages. Hash routes work on a static host. The app requires no server-side application, database, account, or paid API.

For a browser smoke test, start `pnpm preview --port 4320` and run `pnpm test:browser` with Agent Browser and its disposable-session configuration. Use `ATLAS_BROWSER_CONFIG` to point to a local browser configuration if needed.

## Contribute data

[Add your startup to the atlas](docs/contributing-data.md#add-your-startup). Start with your company, one product, and a public source.

The initial catalog contains 9 domains, 26 categories, 33 companies, and 55 products. Vendor statements, editorial categories, and inferred capability overlap are identified in the data. Market and financial metrics remain optional. The biotechnology records are fictional examples.

Edit the YAML in [datasets/cybersecurity](datasets/cybersecurity), run `pnpm data` and `pnpm test`, and include a primary source for claims in your pull request. The compiled `data/<dataset>.json` files can also be consumed independently of the app.

- [Data model and contribution guide](docs/contributing-data.md)
- [Architecture and implementation roadmap](docs/architecture.md)
- [Visual references, skills and performance](docs/visual-development.md)

[MIT License](LICENSE)
