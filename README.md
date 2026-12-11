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

`.github/workflows/verify.yml` runs that same `pnpm verify` on pull requests and on pushes to `main`. It does not publish, deploy, or change the branch.

## What the site documents

`publish-manifest.json` (`release`) is the only version configuration:

- `version`, `npm.integrity`, and `npm.shasum` — the published tarball. `package.json` depends on that exact version, and `pnpm-lock.yaml` records the same integrity.
- `git.releaseCommit` — the SDK commit that release was built from. `apixa@3.0.0` does not publish a `gitHead`, and the SDK repository currently has no release tags, so the SHA is the pin. Prepare checks that `README.md` in the installed package matches that commit.
- `git.commit` — the commit the guides and changelog are read from. It starts equal to `releaseCommit`.

`scripts/prepare.mjs` fetches those commits into `.cache/sdk.git` and generates the Starlight pages, the API reference (from the package `.d.ts` files), and the playground bundle (from the package `dist/`). It stops when the pin, the lockfile, the installed files, the npm registry, or the git revision disagree. A git cache that is missing the pin is fetched; a cache git cannot read is deleted and fetched again. A stamp at `.cache/sdk-pin.json` records the last pin that passed, so a later run does not call the registry again until the pin changes.

Generated output (`src/content/docs`, `src/generated`, `public/runtime`, `CONTENT-REPORT.md`) is not committed.

The site documents one release. npm's `latest` dist-tag is that release. The `next` and `experimental` dist-tags still point at `3.0.0-rc.1`, which is older than `3.0.0`, so they are not a useful second channel. Later commits on the SDK's `main` branch are not mixed in: they are not the commit that was published.

## Upgrading the SDK pin

1. Confirm `npm view apixa@<version> version dist.integrity dist.shasum`.
2. Find the commit whose `README.md` matches the published tarball. Set `release.version`, `release.npm.integrity`, `release.npm.shasum`, `release.git.releaseCommit`, and `release.git.commit` to that release.
3. Run `pnpm add -D --save-exact apixa@<version>`.
4. If the human guides moved, update `release.git.guidesRoot` and `guides`. A guide that exists at the pin and is neither listed nor excluded fails the build.
5. Run `pnpm verify`.

To take documentation fixes from a later commit without changing the runtime, change only `release.git.commit`. Prepare accepts that only when nothing that ships in the package changed between the two commits (`src`, `packages`, the package manifest, and the two publish scripts). Markdown does not count.

## Hosting

`astro build` writes `dist/`. Any static host can serve it. The site does not call a hosting API, and nothing in this repository deploys. The build defaults to the public Cloudflare Workers URL. Set `APIXA_SITE_URL` to a different public origin at build time if the portal moves. The homepage and docs use that origin for their canonical URLs and the shared `/og.png` social card.

The default Run button in the playground executes in an opaque, sandboxed iframe and does not call the network. Sandpack, when opened, sends the example to the CodeSandbox bundler.
