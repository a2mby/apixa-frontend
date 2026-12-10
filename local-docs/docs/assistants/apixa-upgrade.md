---
title: Upgrade Apixa
description: What the apixa-upgrade skill does when an existing Apixa integration moves to a published version.
---

`apixa-upgrade` migrates an existing Apixa integration to a published target version. The agent reads the lockfile, changelog, and migration guide, then updates only the call sites that breaking changes require.

Skills are optional. Ordinary SDK users do not need them. The human migration guide on this site is [Migrating from v2 to v3](/docs/migrations/v2-to-v3/). This page describes the agent skill in [apixa-skills](https://github.com/a2mby/apixa-skills) at tag `v0.1.0`: [`skills/apixa-upgrade/SKILL.md`](https://github.com/a2mby/apixa-skills/blob/v0.1.0/skills/apixa-upgrade/SKILL.md).

Install it with the skills CLI:

```sh
npx skills add a2mby/apixa-skills
```

The [install page](/docs/assistants/install/) has the pinned command and the agent paths. An application that does not depend on `apixa` yet uses [Integrate Apixa](/docs/assistants/apixa-integration/).

## When to use it

Use this skill when you ask the agent to upgrade, migrate, or bump Apixa, to move from v2 to v3, to replace a removed mock-client API, or to fix an integration after an Apixa major release.

The agent changes call sites that the target's migration guide breaks. It leaves working code, custom operations that still match the backend, and unrelated dependencies in place.

## What the agent does

1. **Read the installed version.** It records the version the lockfile resolves (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, or `bun.lock`), not only the range in `package.json`. It records whether the app imports `apixa/react`, `apixa/mocking`, or `apixa/validation`.

2. **Name the target.** You name the target. When you say "latest" or "stable", the agent uses the `latest` dist-tag. It confirms the version with `npm view apixa@<version> version`. It stops when that version is not published. The reviewed target of this skill is `3.0.0`. For any other version, the agent reads that version's changelog and migration guide from the Apixa repository before editing. When those documents do not exist, it stops after the migration plan and says the target has no reviewed contract.

3. **Read the migration contract.** For a move onto `3.0.0` from `2.0.0` or from `3.0.0-rc.0` / `3.0.0-rc.1`, it follows [`references/v2-to-v3.md`](https://github.com/a2mby/apixa-skills/blob/v0.1.0/skills/apixa-upgrade/references/v2-to-v3.md). It searches the app for the removed symbols and call shapes in that file. A symbol the app does not use needs no rewrite. A major upgrade gets that breaking-change list into the plan before the agent edits signatures, middleware, or mock setup.

4. **Plan.** The plan lists files to change, files to leave, and peer bumps required by the target. It stays inside Apixa call sites, their tests, and examples that import `apixa`. It keeps the app's framework, cache, and package layout. It keeps custom operations that still match the backend, and re-homes a removed built-in as a custom operation only when the app calls it. It bumps `react`, `@tanstack/react-query`, or `zod` only when the installed version is outside the target's peer range and the app imports the entry that needs it.

5. **Implement.** It installs the target with the project's package manager, pinning the version it verified. It applies the breaking changes from the reference and keeps the app's auth, routing, and data layer.

6. **Verify.** It runs the project's typecheck and the tests that cover the touched API modules. Failures stay in the report. It fixes failures that come from the migration. It stops and reports failures that come from an unrelated bug or a missing backend fact. It does not describe the upgrade as done while typecheck or those tests fail.

The report lists the previous resolved version and the target version, breaking changes that applied, breaking changes that did not apply, files changed, commands run and their results, and remaining risk, including tests it could not run.

## Reference files

| File | What it covers |
| --- | --- |
| `v2-to-v3.md` | Breaking changes for `apixa@2.0.0`, `3.0.0-rc.0`, and `3.0.0-rc.1` moving to `apixa@3.0.0`. The agent applies a row only when the repository contains that pattern. |

That file was reviewed against Apixa's `docs/guides/migrations/v2-to-v3.md` at commit `cfc44f46b2ae61fda40dbca016d0cca6effaf32a`. It covers:

- Removed built-ins. `getBySlug`, `upsert`, and `search` are not generated. `bulkCreate` and `bulkDelete` are not aliases. The agent keeps a call by declaring a custom operation whose path matches the backend, or by replacing a search with `getAll({ query })` and an upsert with `update` when that is what the backend does.
- Positional writes. `update(id, body, options?)` and `patch(id, body, options?)`. The same tuple is the React mutation variable list. A missing body throws `ValidationError`.
- The removed mock client. `defineMockApi`, `MockApiError`, `InvalidSliceError`, and `MockingErrors` are removed. One `defineApi` with `mock` replaces them. Errors are `MockError` (`isMockError`). A bad `slice` is a `ConfigError` at construction.
- Middleware. `requestMiddleware`, `responseMiddleware`, and `errorMiddleware` become one `middleware` object with `onRequest`, `onAttempt`, `onAttemptResponse`, `onResponse`, and `onError`.
- Other breaks in that file: `ApiState` entries are entities, and operation payloads move to `schema`. Resource `pagination` throws; the agent uses `paginationConfig` on the resource, `pagination` on the operation, and `options.pagination` or `options.query` on the call. `slice` uses array-slice semantics and cannot sit next to pagination. Invalid list payloads throw `ResponseShapeError`. Per-call `responseType` and `redirectOrigins` throw `ConfigError`; those settings stay on the operation. Per-call `maxResponseSize` can only tighten the operation limit. `retry` uses `count`, `delay`, `maxDelay`, `backoff`, and `jitter`. Legacy `retries`, `baseDelayMs`, and `maxDelayMs` throw `ConfigError`. Query serialization is client-wide.
- Changes that are in `3.0.0` and matter when the lockfile resolved `3.0.0-rc.0` or `3.0.0-rc.1`: React query keys omit per-call `headers` and `meta`, `infinite.query` is only for operations whose first argument is request options, `createMany` multipart aliases and `jsonFields` apply per item, and a mock rejects a body the live encoder would reject.

Peers recorded for `3.0.0` in that reference: Node.js `>=22`, TypeScript `>=5.5`, optional React `^18 || ^19`, optional `@tanstack/react-query` `^5.90.1`, optional `zod` `^4`.

## Compatibility

Requires Node.js `>=22` and TypeScript `>=5.5`. The reviewed target is `apixa@3.0.0`, including upgrades from `apixa@2.0.0` and the `3.0.0` release candidates (`3.0.0-rc.0` and `3.0.0-rc.1`).

React `^18.0.0 || ^19.0.0`, `@tanstack/react-query` `^5.90.1`, and Zod `^4.0.0` are optional peers. The agent bumps one of them only when the installed version is outside that range and the app imports the entry that needs it.
