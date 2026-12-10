# Portal agents

This repository is the Apixa developer portal: a static Astro + Starlight site. It does not change the SDK (`a2mby/apixa`) and does not publish anything. It builds from a clean clone with no sibling checkout.

## Where versions come from

`publish-manifest.json` → `release` is the only place a version is written:

| Field                                  | Meaning                                                                      |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| `release.version`                      | The documented release, for example `3.0.0`.                                 |
| `release.npm.integrity`                | sha512 of the published tarball. Must equal the `pnpm-lock.yaml` entry.      |
| `release.git.releaseCommit`            | The SDK commit the release was built from.                                   |
| `release.git.commit`                   | The SDK commit the guides and changelog are read from.                       |
| `release.git.guidesRoot`               | Where the human guides live at `release.git.commit`.                         |

`package.json` depends on `apixa` at exactly `release.version`. Components import `src/release.ts`; never type a version number into `src/` or `examples/` (`tests/release.test.ts` fails if you do).

`node scripts/prepare.mjs` fetches the two commits by SHA into `.cache/sdk.git`, then refuses to continue unless the manifest, `package.json`, the lockfile, the installed package, and the git revision all describe the same release. `APIXA_SDK_REPO=<path or url>` changes where the commits are fetched from (for example a local clone); the SHAs are still enforced.

## Edit here

- Which guides are public: `publish-manifest.json` → `guides`. A guide that exists at the pinned commit but is neither listed nor excluded fails `prepare`.
- Do not edit `src/content/docs/` or `src/generated/`. `prepare` regenerates them.
- Examples: `examples/`, plus a row in `examples/catalog.ts`. The same file is typechecked, executed against the pinned package, and shown in the playground.
- Public explanations for root exports: `reference/notes.json` (`prepare` fails if a note names an export the package does not have).
- Visual tokens: `src/styles/tokens.css`.

## Releasing a new Apixa version to the portal

1. In the SDK, tag the released commit and confirm `npm view apixa@<v> dist.integrity`.
2. `pnpm add -D --save-exact apixa@<v>`, then set `release.version`, `release.npm.integrity`, `release.git.releaseCommit` and `release.git.commit` (and `guidesRoot` if the guide folder moved).
3. `pnpm verify`. Fix guide-list and example failures; they mean the API or the docs changed.

To pick up documentation fixes made after a release, move only `release.git.commit` forward. `prepare` accepts it only if nothing that ships in the npm package changed since `releaseCommit` (Markdown aside).

## Checks

```sh
pnpm install --frozen-lockfile
pnpm verify
```

`verify` prepares content, typechecks, runs Vitest (examples run against the installed package), checks documentation links, builds, and runs Playwright (`pnpm exec playwright install chromium` once).
