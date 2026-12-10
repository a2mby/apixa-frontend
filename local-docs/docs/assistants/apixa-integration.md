---
title: Integrate Apixa
description: What the apixa-integration skill does when an existing TypeScript app adopts apixa@3.0.0.
---

`apixa-integration` integrates published `apixa@3.0.0` into an existing TypeScript application. The agent discovers the project and its backend contract, then installs and wires only the needed capabilities: typed `defineApi` resources, optional mocking, optional React and TanStack Query hooks, file uploads and downloads, and schema validation.

Skills are optional. Ordinary SDK users do not need them. The human guide for a project that does not use Apixa yet is [Adopt Apixa](/docs/migrations/adopt-apixa/). This page describes the agent skill in [apixa-skills](https://github.com/a2mby/apixa-skills) at tag `v0.1.0`: [`skills/apixa-integration/SKILL.md`](https://github.com/a2mby/apixa-skills/blob/v0.1.0/skills/apixa-integration/SKILL.md).

Install it with the skills CLI:

```sh
npx skills add a2mby/apixa-skills
```

The [install page](/docs/assistants/install/) has the pinned command and the agent paths. When `package.json` or the lockfile already depends on `apixa`, the agent stops and follows [Upgrade Apixa](/docs/assistants/apixa-upgrade/).

## When to use it

Use this skill when you ask the agent to integrate, install, configure, or adopt Apixa, to add an Apixa client to an existing app, or to connect a frontend to a backend with Apixa.

The agent adds a capability only when the plan needs it. It keeps the project's module style, file layout, formatter, and architecture.

## What the agent does

The consumer contract is `apixa@3.0.0`. The agent reads [`references/contract.md`](https://github.com/a2mby/apixa-skills/blob/v0.1.0/skills/apixa-integration/references/contract.md) before the first install or import.

1. **Discover the project.** It names the package manager, the framework, the TypeScript setup, the existing HTTP layer, how authentication works today, and where backend paths and payload shapes are defined. It reads `package.json`, the lockfile, `tsconfig`, the framework config, current API modules, auth code, tests, and any OpenAPI, GraphQL, or backend schema in the repo. An OpenAPI document is a source of paths and shapes. The contract reference does not include an OpenAPI importer.

2. **Plan.** The plan names each capability to add and each one to leave out.
   - Core is the client. One `defineApi` per backend, or `defineApis` when the app calls more than one.
   - Mocking when tests or local development need data without that backend. The plan leaves mocking out when a reachable backend is the source of truth.
   - `apixa/react` when the app already uses React and you want TanStack Query, or when `@tanstack/react-query` is already a dependency. The plan leaves React out for a Core-only or non-React app.
   - `apixa/validation` when the project uses Zod 4 or asks for that helper. A Standard Schema validator the project already has can go on Core `schema` without that subpath.
   - File handling when the backend contract uploads or downloads files.
   - Server-rendering rules when the app has Server Components or another server render.

   Resource paths, methods, and payload fields come from the repo or from you. The agent asks for a base URL, a path, or a body shape that is not written down, and leaves that resource out until it is known.

3. **Install.** The lockfile resolves `apixa@3.0.0`, and the only new packages are the peers this plan needs. The agent uses the project's package manager. Import paths and install commands are in `contract.md`.

4. **Core client.** The app constructs one typed client from the real entities, uses the app's existing session code for credentials, and calls it from the current data layer. The agent follows `core.md`. Custom operations, middleware, and authentication are in `operations.md`. It overrides a built-in `path` when the backend does not use Core's default URL. A path that is not one of the 13 built-ins is a custom operation.

5. **Mocking.** The agent runs this step when the plan includes mocking. Mocked and live resources share one `defineApi` config. Records come from the backend contract or from a named dataset whose shape matches that contract. A custom operation on a mocked resource has a `mock` handler when tests call it. The agent follows `mocking.md`.

6. **React and TanStack Query.** The agent runs this step when the plan includes React. The app has one TanStack Query cache. Hooks call the same client as the rest of the app. Each mutation has an explicit invalidation policy. Server Components prefetch through `apixa/react/advanced` and render hooks only in client components. The agent follows `react.md`, including the Server rendering section when the app renders on the server.

7. **Files.** The agent runs this step when the plan includes files. Uploads send `File` or `Blob` on declared `fileFields`. Downloads set `responseType` on the operation. A URL stored for later is a value returned by the backend. A `blob:` URL from `URL.createObjectURL` stays local to the browser session. The agent follows `files.md`.

8. **Validation and errors.** When the plan includes schemas, the agent follows `validation.md`. At the boundary where the app already handles HTTP failures, it narrows with `isHttpError`, `isApiError`, `isMockError`, and `isTimeoutError`.

9. **Verify.** The project's typecheck passes, the tests the agent ran pass, and the report below is filled in. A failing command stays in the report as incomplete. The agent follows `verification.md`.

The report lists installed packages and versions, resources and operations added, capabilities used (`core`, `mocking`, `react`, `files`, `validation`), commands run and their results, backend facts still missing, and existing code left in place.

## Reference files

The skill directory keeps these next to `SKILL.md`. Paths are under [`skills/apixa-integration/references/`](https://github.com/a2mby/apixa-skills/tree/v0.1.0/skills/apixa-integration/references) at tag `v0.1.0`.

| File | What it covers |
| --- | --- |
| `contract.md` | Install commands, published entry points, the 13 built-in operations, and `defineApis` for more than one backend. |
| `core.md` | The typed client, calls, selection, root query and response, pagination, and time, cancel, and retry. |
| `files.md` | `fileFields` uploads of `File` or `Blob`, downloads via `responseType`, progress, validation, mock files, advanced transfers, and presigned URLs. |
| `mocking.md` | `mock` on a resource, named datasets, custom mock handlers, and reset. |
| `operations.md` | Custom operations, the `middleware` object, authentication, and redirects. |
| `react.md` | `ApixaProvider`, reads, infinite queries, mutations, hook-free helpers, and server rendering. |
| `validation.md` | Entity state, operation `schema`, and error classes. |
| `verification.md` | Typecheck, the tests that cover the change, and what to inspect when a check fails. |

## Compatibility

Requires Node.js `>=22` and TypeScript `>=5.5`. Targets `apixa@3.0.0`. React 18 or 19 and `@tanstack/react-query` `^5.90.1` only for `apixa/react`. Zod `^4` only for `apixa/validation`.

From the skills collection's compatibility file: React `^18.0.0 || ^19.0.0` is an optional peer of `apixa/react`. `@tanstack/react-query` `^5.90.1` is an optional peer of `apixa/react` and `apixa/react/advanced`. Zod `^4.0.0` is an optional peer of `apixa/validation`.
