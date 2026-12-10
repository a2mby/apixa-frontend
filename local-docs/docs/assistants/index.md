---
title: AI coding assistants
description: Optional agent skills that integrate or upgrade published Apixa in an existing TypeScript app.
---

<!-- skills-snapshot: 0.1.0 apixa@3.0.0 -->

Apixa skills are instructions an AI coding agent follows when it changes an application. Skills collection **0.1.0** is published in [apixa-skills](https://github.com/a2mby/apixa-skills) at tag [`v0.1.0`](https://github.com/a2mby/apixa-skills/releases/tag/v0.1.0) (commit [`f65cf2cc94bc73ac2d502cea01ace1b8d7d5dab9`](https://github.com/a2mby/apixa-skills/commit/f65cf2cc94bc73ac2d502cea01ace1b8d7d5dab9)). It targets **apixa@3.0.0**.

Skills are optional. Ordinary SDK users do not need them. The SDK is the [`apixa`](https://www.npmjs.com/package/apixa) package, installed with the project's package manager and documented in [Install Apixa](/docs/getting-started/install/). A skill does not ship that package. It tells the agent how to add `apixa@3.0.0` to an existing TypeScript application, or how to move an application that already depends on `apixa` onto a reviewed version.

The agent reads the project and a reviewed contract, then edits the call sites that contract names. These pages describe that contract as it was tagged. They do not follow later commits on the default branch.

## The two skills

| Skill | Use it when |
| --- | --- |
| [Integrate Apixa](/docs/assistants/apixa-integration/) | The app does not depend on `apixa` yet. The agent discovers the project and the backend contract, then installs and wires only the capabilities that plan needs. |
| [Upgrade Apixa](/docs/assistants/apixa-upgrade/) | The app already depends on `apixa`. The agent reads the lockfile, changelog, and migration guide, then updates the call sites that breaking changes require. |

Install both from the repository with the skills CLI:

```sh
npx skills add a2mby/apixa-skills
```

The [install page](/docs/assistants/install/) has the non-interactive command, the `v0.1.0` pin, a manual copy, and the agent directories.

## Agents

This release installs into five agents: Claude Code, Codex, Cursor, Gemini CLI, and OpenCode. Paths and flags are on the [install page](/docs/assistants/install/).

## Compatibility

| | |
| --- | --- |
| Skills | 0.1.0 |
| Tested Apixa version | apixa@3.0.0 |
| npm dist-tag the skills collection checks | `latest` |
| SDK release commit recorded by the skills collection | `007e4919ba4420a410e92d19e1089388273b2cef` |
| Node.js | `>=22` |
| TypeScript | `>=5.5` |
| React, optional, for `apixa/react` | `^18.0.0` or `^19.0.0` |
| `@tanstack/react-query`, optional, for `apixa/react` and `apixa/react/advanced` | `^5.90.1` |
| Zod, optional, for `apixa/validation` | `^4.0.0` |

A Core-only app installs `apixa` and no extra packages. React, TanStack Query, and Zod are optional peers. The skills CLI itself requires Node.js 22.20 or newer, which is separate from the package engine above.

`apixa@3.0.0` is the tested target of skills 0.1.0. A newer Apixa release is covered by these skills after the skills collection reviews it and lists that version in `testedApixaVersions`.
