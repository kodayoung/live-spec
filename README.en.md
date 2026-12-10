# live-spec

**English** | [한국어](README.md)

![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg) ![node >=22](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)

A planning tool that sits in front of your local dev server and layers a screen-spec panel, mock API responses, and element-level comments on top of the running app. It does not modify your front-end code.

![A login screen with the spec panel open next to it. Clicking the "ID input" item in the panel lights up a green outline around the ID field on the page](docs/images/panel.png)

> **Note on language.** The tool's UI text, the sample project, and the source comments are in Korean. The [glossary](docs/en/glossary.md) maps the labels you will see to English.

## Table of contents

- [Overview](#overview)
- [Features](#features)
- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Commands](#commands)
- [Supported platforms](#supported-platforms)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

## Overview

live-spec shows the screen spec next to the screen being developed. APIs that do not exist in the backend yet are answered with mock responses, so a planned flow can be clicked through exactly as designed.

- Screen specs are YAML files, so they live in version control with the code and can be kept per plan (per branch).
- Comments left on the screen become GitLab issues, so issue tracking and Q&A stay in one place.
- To keep Figma, issues, and the running screen describing the same thing, live-spec reads a knowledge base (one JSON file of descriptions per screen), attaches it to the screen, and shows its change history.

See [Background](docs/en/background.md) for the motivation and how the knowledge base is maintained.

## Features

- **Spec panel.** Lists the planning items for the current screen in numeric order. Selecting an item highlights the matching element on the page; selecting an element on the page jumps to its item.
- **Change markers.** When you are viewing a plan (branch), numbered pins appear where the plan adds or changes something, even with the panel closed.
- **Check order.** A per-plan checklist of what to click, and in what order.
- **Comments pinned to the screen.** Click an element or drag a region to leave a comment; it is filed as a GitLab issue together with a screenshot. `@` mentions, replies, and resolve are supported.
- **Description history.** Shows when and how each item's description changed, based on the knowledge base's git history. You can also snapshot the whole spec set as a version and compare two versions.
- **Mocks.** Stand in for APIs the backend does not have yet. Switch between success, empty list, error, and loading states.
- **Edit in the panel.** When the tool runs on your own machine, edits made in the panel are written straight to the YAML files.
- **Share links.** Bundle the screens and specs and publish them to GitLab Pages. Viewers open a URL; nothing to install.

## How it works

```
Browser ──▶ live-spec (localhost:4000) ──▶ front-end dev server (3000) ──▶ backend
                 │
                 ├─ APIs that do not exist yet → answered with mock responses
                 ├─ spec panel next to the screen
                 └─ comments on elements/regions → stored as GitLab issues
```

Specs and mocks are written as YAML in a separate **project folder** (for example a planning-docs repository), not in the front-end repository. One tool can therefore serve many projects.

## Requirements

- Node.js 22 or later
- A front-end project you can run locally (for example with `pnpm dev`)
- Optional: a GitLab account and token for comments and share links; a Chrome install usable by Playwright for the screen check (`npm run check`)

## Quick start

```bash
npm install
npm run setup   # reports what is missing and creates .env
npm run dev
```

Start the front-end dev server first, then open `http://localhost:4000`.
With `PROJECT_DIR=example` in `.env`, live-spec reads the sample login-screen project in `example/`.

The [getting started guide](docs/en/getting-started.md) walks through this step by step.

## Configuration

Configuration lives in `.env`. `npm run setup` copies `.env.example` to `.env` for you.

| Variable | Description | Default |
|---|---|---|
| `FRONT_URL` | Address of the front-end dev server | `http://localhost:3000` |
| `PORT` | Port live-spec listens on | `4000` |
| `PROJECT_DIR` | Project folder holding specs, mocks, snapshots, and `plans.yaml` | `example` |
| `MOCK_MODE` | `off` / `partial` / `all` / `record` | `partial` |
| `GITLAB_URL`, `GITLAB_TOKEN`, `GITLAB_PROJECT_ID` | Where comments are stored (leave empty to turn comments off) | |
| `COMMENT_PROVIDER` | Where comments go. With `github`, uses `GITHUB_TOKEN` and `GITHUB_REPO` | `gitlab` |

The full list is in the [configuration reference](docs/en/configuration.md) and [`.env.example`](.env.example).

## Commands

| Command | Description |
|---|---|
| `npm run dev` | Start the tool |
| `npm run setup` | Check your environment |
| `npm run check -- --list` | List the per-menu check commands |
| `npm run check -- "<menu> >"` | Check that the spec items of that menu's screens can find their elements on the page |
| `npm run gen` | Regenerate spec files from the knowledge base |
| `npm run snapshot "<name>"` | Save the whole current spec set as a named version |
| `npm run snapshots` | List saved versions |
| `npm run snapdiff -- A B` | Diff two versions |
| `npm run bundle` | Build the bundle for a share link ([Plans and share links](docs/en/sharing.md)) |
| `npm run check:comments` | Check the comment-issue format |
| `npm run check:github` | Check the GitHub comment adapter (against a mock server) |
| `npm run check:locator` | Check element CSS-path locators |

## Supported platforms

Comments (issues), share links (Pages), and fetching a remote knowledge base are implemented for GitLab.
When you run the tool locally, comments can also be filed as GitHub issues: set `COMMENT_PROVIDER=github` with `GITHUB_TOKEN` and `GITHUB_REPO` (owner/repo) in `.env` (see [Setup](docs/en/setup.md#4-2-create-a-github-token-only-if-comments-go-to-github-issues)). Share links and the remote knowledge base are still GitLab-only.
Without GitLab or GitHub, the spec panel, mocks, in-panel editing, and the screen check still work; only comments and share links are disabled.

## Documentation

| Document | Contents |
|---|---|
| [Getting started](docs/en/getting-started.md) | First run with the bundled example |
| [Setup](docs/en/setup.md) | Prerequisites, GitLab token, attaching to another front end |
| [Configuration reference](docs/en/configuration.md) | Every `.env` variable |
| [Usage](docs/en/usage.md) | Panel, comments, editing, markers |
| [Plans and share links](docs/en/sharing.md) | `plans.yaml`, writing specs, share links, handing code over, failure-state mocks |
| [Troubleshooting](docs/en/troubleshooting.md) | Common problems |
| [Glossary](docs/en/glossary.md) | Korean UI labels and terms |
| [Background](docs/en/background.md) | Why it exists |

## Contributing

Issues and pull requests are welcome. For larger changes, please open an issue to discuss the direction first. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 Dayoung Ko
