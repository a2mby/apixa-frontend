# Website agents

The portal is a private workspace package, `@apixa/website`. It does not change the SDK.

## Edit here

- Human guides: `docs/guides/humans/`, then add the file to `website/publish-manifest.json` if it should be public.
- Do not edit `website/src/content/docs/`. `node website/scripts/prepare.mjs` regenerates it.
- Examples: `website/examples/`. Add a row to `website/examples/catalog.ts`. The same file is typechecked, executed, and shown in the playground.
- Public explanations for root exports: `website/reference/notes.json`.
- Visual tokens: `website/src/styles/tokens.css`. Starlight and the product pages both import it.

## Channels

- Stable is the npm tarball `apixa@2.0.0`, cached under `website/.cache/` (gitignored).
- Next is this repository. `3.0.0-rc.1` is not on npm.
- Do not publish `docs/guides/agents`, `docs/audits`, `docs/story.md`, `docs/decisions`, or `docs/conventions.md`.

## Checks

From the repository root:

```sh
pnpm --filter @apixa/website verify
```

That prepares content, typechecks examples, runs Vitest, checks links, builds the static site, and runs Playwright.

## Release sync

| SDK change            | Also update                                                                                  |
| --------------------- | -------------------------------------------------------------------------------------------- |
| New root export       | `src/index.ts`, `docs/public-api.md`, `website/reference/notes.json`, then regenerate        |
| New guide             | `docs/guides/humans/` and `website/publish-manifest.json`                                    |
| Breaking change       | `docs/guides/humans/migrations/` and `CHANGELOG.md`                                          |
| New npm stable        | `website/publish-manifest.json` channel label and `website/scripts/prepare.mjs` pack version |
| Mock or call behavior | the matching file in `website/examples/`                                                     |
