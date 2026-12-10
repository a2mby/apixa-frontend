# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated by the portal brief and already specified there: Astro, Starlight, React islands, Motion, GSAP, Sandpack, StackBlitz SDK, Vitest, Playwright, TypeDoc. The library itself stays a pnpm workspace (`pnpm@9.15.0`). Hosting provider is undecided; the site must stay a static build.

Assumptions below are inferred from the portal brief and the repository because that brief required autonomous implementation and forbade stopping for decisions it already specified. They are not a separate user interview.

## Users

TypeScript developers evaluating or adopting Apixa. They need to see what the library actually does, read accurate docs, run real examples, and tell Stable from Next. Maintainers are a second audience: they keep the site aligned with the SDK without publishing internal notes.

## Product Purpose

Apixa is an open-source TypeScript library that defines an API once and generates a typed client. The developer portal exists so that definition, the generated operations, the docs, and the runnable examples stay the same thing.

Success means a developer can install the documented version, follow a guide, and run an example that uses the real package.

## Positioning

One resource definition produces the typed operations. Custom operations stay in that same definition. Mocking uses the same client shape and does not fall through to the network. Core does not depend on React.

## Operating Context

Developers install the npm package `apixa` (ESM, Node.js 22+). React hooks are an optional entry (`apixa/react`) and need React 18 or 19 plus `@tanstack/react-query`. Validation is an optional entry (`apixa/validation`) and needs Zod 4. `apixa/mocking/node` is Node-only.

Repository: https://github.com/a2mby/apixa. License: MIT. Author: Abdalrahman bani younes.

## Capabilities and Constraints

Published npm versions (verified 2026-12-03): `0.0.0-stage`, `0.1.0`, `1.0.0-rc.0`, `2.0.0`, `3.0.0-rc.0`. Dist-tags at that check: `latest` → `3.0.0-rc.0`, `experimental` → `2.0.0`, `next` → `1.0.0-rc.0`. `3.0.0-rc.1` is the version in this working tree and is not on npm. The in-repo changelog still describes `2.0.0` as the published latest; that sentence is older than the registry.

Portal channels:

- Stable documents `2.0.0`, the latest published version that is not a prerelease.
- Next documents this repository's `3.0.0-rc.1` tree. It is development documentation, not the `latest` install.

The portal must not change SDK runtime, public types, package versions, or existing canonical docs. It must not commit, push, or deploy unless the owner asks. Internal docs (agent guides, audits, story, conventions, ADRs, contributor publish notes) are not public site content.

Undecided: production hostname and hosting provider. Canonical URL in the build is a placeholder (`https://apixa.dev`) until the owner chooses one.

## Brand Commitments

Name: Apixa. Tagline already used by the library: "Define your API once. Use it everywhere." Voice is technical and specific. No invented metrics, testimonials, or adoption counts. Do not copy TanStack's branding, layout, colors, or identity. Quality bar is that class of developer portal.

## Evidence on Hand

Canonical human guides under `docs/guides/humans/` (getting started, features, migrations). Public export contract: `docs/public-api.md`. Request flow: `docs/architecture.md`. Changelog: `CHANGELOG.md`. Runnable behavior is the workspace source and the published `apixa@2.0.0` tarball. No logo file, no customer list, no benchmark numbers.

## Product Principles

1. Document only behavior the package actually has.
2. One example source feeds the docs, the playground, and the tests.
3. Stable and Next are different content, not a label.
4. Generated API pages stay tied to public entry points and still get a human explanation.
5. Internal engineering notes never publish themselves.

## Accessibility & Inclusion

WCAG 2.2 AA for the portal: keyboard access, focus, contrast, names for controls, and a reduced-motion path.
