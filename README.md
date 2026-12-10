# Apixa developer portal

Static site for the Apixa documentation, playground, and architecture notes. The SDK packages are not modified by this app.

Hosting is not chosen. `astro build` writes `website/dist/`. Any static host can serve that directory. The site does not call a hosting API.

Set the real origin in `website/astro.config.mjs` (`site`) and `website/public/robots.txt` before a public deploy. The placeholder is `https://apixa.dev`.

## Commands

From the repository root:

```sh
pnpm install
pnpm --filter @apixa/website dev
pnpm --filter @apixa/website verify
```

`verify` generates content, typechecks examples, runs Vitest, checks documentation links, builds, and runs Playwright.

Individual steps, from `website/`:

```sh
node scripts/prepare.mjs
pnpm typecheck
pnpm test
pnpm test:docs
pnpm build
pnpm exec playwright install chromium
pnpm test:browser
```

`prepare.mjs` downloads `apixa@2.0.0` into `website/.cache` (gitignored), bundles the browser runtimes, and writes Starlight pages under `website/src/content/docs` (gitignored).

## Channels

| Channel             | Source                        |
| ------------------- | ----------------------------- |
| Stable, `/docs/`    | npm package `apixa@2.0.0`     |
| Next, `/docs/next/` | this repository, `3.0.0-rc.1` |

`3.0.0-rc.1` is not on npm. The `latest` dist-tag was `3.0.0-rc.0` when this site was built.

## Deploy later

Cloudflare Pages, Vercel, and GitHub Pages can all publish `website/dist` with no code change, as long as the host uses static output and does not inject a required adapter. Build command: `pnpm --filter @apixa/website build`. Output directory: `website/dist`.

Playwright and the local playground do not need those hosts. The default Run button stays on this origin's opaque iframe and does not call the network. Sandpack, when opened, sends the example to the CodeSandbox bundler.

PR-Agent is not part of the website test suite. `.github/workflows/pr-agent.yml` is manual and fails if `OPENAI_KEY` is missing, so a green pull-request check is not a review. Documentation drift is still caught by `pnpm test:docs` and the example tests.
