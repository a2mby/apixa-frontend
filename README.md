# Apixa developer portal

Static site for the Apixa documentation, playground, and architecture notes. It documents one pinned release of the `apixa` package. It does not modify the SDK and does not publish.

## Requirements

- Node.js 22+
- pnpm 9 (`packageManager` is set; use Corepack or `npm i -g pnpm@9.15.0`)
- `git` on `PATH` (the guides are fetched from the SDK repository by commit SHA)
- Network access on the first run. Later runs use `.cache/`.

## Commands

```sh
pnpm install --frozen-lockfile
pnpm dev                          # prepares content, then astro dev
pnpm verify                       # prepare, typecheck, unit tests, docs links, build, browser tests
pnpm exec playwright install chromium   # once, before test:browser
```

Individual steps: `pnpm prepare:content`, `pnpm typecheck`, `pnpm test`, `pnpm test:docs`, `pnpm build`, `pnpm test:browser`.

## What the site documents

`publish-manifest.json` (`release`) pins the release:

- the npm package `apixa@<version>` and its integrity hash, installed as an exact devDependency and locked in `pnpm-lock.yaml`;
- the SDK git commit the guides and changelog are read from.

`scripts/prepare.mjs` checks that those agree before generating anything. It generates the Starlight pages, the API reference (from the package's `.d.ts` files), and the browser runtime for the playground (from the package's `dist/`). Generated output (`src/content/docs`, `src/generated`, `public/runtime`, `CONTENT-REPORT.md`) is not committed.

The site has one documentation set. There is no Next channel: the SDK's `main` branch has no public API changes beyond the pinned release. Add a channel back when it does.

## Hosting

`astro build` writes `dist/`. Any static host can serve it. The site does not call a hosting API, and nothing in this repository deploys. Set the real origin in `astro.config.mjs` (`site`) and `public/robots.txt` before a public deploy; the placeholder is `https://apixa.dev`.

The default Run button in the playground executes in an opaque, sandboxed iframe and does not call the network. Sandpack, when opened, sends the example to the CodeSandbox bundler.
