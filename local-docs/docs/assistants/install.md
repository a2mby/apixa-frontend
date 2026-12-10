---
title: Install skills
description: Install the Apixa 0.1.0 agent skills with the skills CLI or by copying the skill folders.
---

Install into the application that will use Apixa. Skills are optional. Ordinary SDK users do not need them. The package install is [Install Apixa](/docs/getting-started/install/).

These commands are from [apixa-skills](https://github.com/a2mby/apixa-skills) tag `v0.1.0` (`docs/installation.md`). The CLI is [`skills`](https://github.com/vercel-labs/skills). Its command reference is `docs/commands.md` in that repository. Node.js 22.20 or newer is required for the skills CLI. Node.js 22 or newer is required for the `apixa` package.

## Skills CLI

From the consumer project, this command asks which skills and agents to install:

```sh
npx skills add a2mby/apixa-skills
```

Non-interactive install of both skills:

```sh
npx skills add a2mby/apixa-skills --skill apixa-integration --skill apixa-upgrade -y
```

One agent adds `-a <flag> -y`. Flags are in the table below. Claude Code:

```sh
npx skills add a2mby/apixa-skills --skill apixa-integration --skill apixa-upgrade -a claude-code -y
```

User-wide install adds `-g`. `--copy` copies files instead of linking them. List the skills in the repository:

```sh
npx skills add a2mby/apixa-skills --list
```

`DISABLE_TELEMETRY=1` disables the CLI usage report.

## Pin this release

The install doc writes `@<tag>` once a tag exists. Tag `v0.1.0` is that release:

```sh
npx skills add a2mby/apixa-skills@v0.1.0 --skill apixa-integration --skill apixa-upgrade -y
```

## Manual copy

The install doc at this tag clones the repository and copies the skill folders. That clone follows the default branch. Check out tag `v0.1.0` before copying so the folders match this release. The folder name stays `apixa-integration` or `apixa-upgrade`, matching `name` in `SKILL.md`. Copy `SKILL.md` and `references/` together. An agent that only receives `SKILL.md` cannot open the references that file points at.

```sh
git clone https://github.com/a2mby/apixa-skills.git
git -C apixa-skills checkout v0.1.0
mkdir -p /path/to/your-app/.claude/skills
cp -R apixa-skills/skills/apixa-integration /path/to/your-app/.claude/skills/apixa-integration
cp -R apixa-skills/skills/apixa-upgrade /path/to/your-app/.claude/skills/apixa-upgrade
```

Replace `.claude/skills` with the project path or the user path for the agent you are installing. The example above is Claude Code's project path.

## Agents

| Agent | `-a` flag | Project install | User install (`-g`) |
| --- | --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/skills) | `claude-code` | `.claude/skills/` | `~/.claude/skills/` |
| [Codex](https://developers.openai.com/codex/skills) | `codex` | `.agents/skills/` | `~/.agents/skills/` |
| [Cursor](https://cursor.com/docs/context/skills) | `cursor` | `.agents/skills/` | `~/.cursor/skills/` |
| [Gemini CLI](https://geminicli.com/docs/cli/skills/) | `gemini-cli` | `.agents/skills/` | `~/.gemini/skills/` |
| [OpenCode](https://opencode.ai/docs/skills) | `opencode` | `.agents/skills/` | `~/.config/opencode/skills/` |

Cursor also discovers project skills in `.cursor/skills/` and user skills in `~/.agents/skills/`.

Codex, Cursor, Gemini CLI, and OpenCode share `.agents/skills/` for a project install. One copy in that directory covers those four. Claude Code uses `.claude/skills/`.

## After install

Ask the agent to integrate Apixa, or to upgrade an existing Apixa dependency. See [Integrate Apixa](/docs/assistants/apixa-integration/) and [Upgrade Apixa](/docs/assistants/apixa-upgrade/).
