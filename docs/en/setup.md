# Setup

[한국어](../setup.md) | **English**

If you only want a first run, [Getting started](getting-started.md) is shorter. This page covers a real installation.

## 1. Prerequisites

- **Node.js 22 or later** ([nodejs.org](https://nodejs.org))
- A **front-end repository** that is already cloned and runs locally (the docs use `pnpm dev`; any dev server works)
- A **knowledge base** (the `kb` folder extracted from Figma planning documents) if you use one. It is optional: specs can carry their descriptions directly, as the bundled `example/` does
- A **project folder** holding the specs and mocks. For a new project, copy `example/` into that project's planning-docs repository and start from there

## 2. Install

```bash
npm install
npm run setup
```

`npm run setup` **does not fix anything; it only tells you what is needed and why**, because every machine has different paths.
If there is no red `✗`, you can start.

## 3. Fill in `.env`

`npm run setup` creates `.env` for you. Edit it for your machine. The most important variables:

| Variable | Meaning | If missing |
|---|---|---|
| `FRONT_URL` | Front-end dev server address (usually `http://localhost:3000`) | The page does not load |
| `PROJECT_DIR` | Project folder. `specs/`, `mocks/`, `snapshots/`, and `plans.yaml` all live inside it | Reads the bundled `example/` |
| `KB_DIR` | Knowledge-base folder. **Comma-separated** for several | No descriptions |
| `FRONT_REPO` | Path of the front-end repository (worktree) you are looking at | The panel shows no branch |
| `GITLAB_TOKEN`, `GITLAB_PROJECT_ID` | **Your own** GitLab token and the project that stores comments (below) | Comments are off |

Every variable, including the ones not listed here, is in the [configuration reference](configuration.md).

> **`.env` is not committed.** Keep tokens and passwords only there.

**Attaching to a different front end.** Everything that differs between products is collected in `.env`. The only front-end assumptions left in the code are below. If one does not hold, only that feature quietly drops out.

| Where | Assumption | If it does not hold |
|---|---|---|
| CSS at the top of `overlay/overlay.js` | The full-screen root uses Tailwind `w-screen`; right-side windows use `fixed right-0`, `inset-0`, or a vaul drawer | The page does not narrow when the panel opens, and the panel covers part of it |
| `scripts/check-specs.js` | The login screen is `/login`, with `아이디` (ID) and `비밀번호` (password) inputs and a `로그인` (log in) button | `npm run check` cannot log in |

## 4. Create a GitLab token (only if you use comments)

Comments are stored as issues in a GitLab project. Without a token everything else keeps working and only comments are off.

**Each person creates a token with their own account.** If someone else's token is used, comments are attributed to that person.

GitLab → profile (top right) → **Edit profile** → **Access tokens** → new token.

Under **Project access**, choose the project that will store comments, and tick:

| Permission | Why |
|---|---|
| `Project: Read` | Verify the project |
| `Work Item: Read` | Read comments |
| `Work Item: Create` | Post comments and replies |
| `Member: Read` | `@` mention autocomplete |
| `Label: Read` | Check labels |

Put the value in `GITLAB_TOKEN=` in `.env`, and the project in `GITLAB_PROJECT_ID=`, together with `GITLAB_URL=` (for example `https://gitlab.example.com`).

> **Your role in the project must be Reporter or higher.** At a lower level (Guest), GitLab silently drops the issue's labels, so the comment you posted never shows up in the list. The tool reports "labels were not attached" when this happens.

> **Windows note.** Your user environment variables may already contain a `GITLAB_TOKEN` from another account. The tool prefers `.env`, and when you post your first comment it **prints the actual author to the console**. If it is not you, a warning appears; check `.env`.
> Set `GITLAB_EXPECTED_USER` to your GitLab username to get a warning at startup too.

## 4-2. Create a GitHub token (only if comments go to GitHub issues)

Put `COMMENT_PROVIDER=github` in `.env` to file comments as GitHub issues instead of GitLab issues. The issue body, labels (`화면코멘트`, `메뉴::…`), replies, resolving (closing and reopening the issue), and `@` mentions work the same as on GitLab.
Share links (`npm run bundle`, `npm run deploy`) and the remote knowledge base follow the same setting. For share links, see [Sharing · Using GitHub](sharing.md#using-github).
To fetch the remote knowledge base, also give the token **Contents: Read** on that repository.

Create the token with **your own** account: GitHub → Settings → Developer settings → **Fine-grained personal access tokens** → new token.
Under **Repository access**, choose the repository that stores comments (and the `KIT_GITHUB_REPO` repository if you use it), and grant:

| Permission | Why |
|---|---|
| `Issues: Read and write` | Read, post, reply to, and resolve comments; attach labels |
| `Contents: Read and write` | Only for committing screenshots. Without it, the screenshot is dropped and the text is still posted |
| `Metadata: Read` | Included by default |

Put the value in `GITHUB_TOKEN=` in `.env`, and the repository in `GITHUB_REPO=owner/repo`.
With a classic token, private repositories need the `repo` scope and public ones `public_repo`.

> **Your repository role must be Triage or higher.** Below that, GitHub silently drops the issue's labels, so the comment never shows up in the list. The tool reports "labels were not attached" when this happens.

**How screenshots are attached.** GitHub's API cannot attach files to issues. live-spec commits the PNG to a dedicated branch (`GITHUB_CAPTURE_BRANCH`, default `live-spec-captures`) and links it at the end of the issue body.
- The branch is created on the first screenshot, with no shared history with your default branch, so it stays out of your code history and pull requests.
- In a public repository, screenshots are public too; in a private one, only people with access see them.
- Each screenshot is a commit and uses repository storage. Delete the branch to clean up (images in issues will break).

## 5. Run

```bash
npm run dev
```

The console reports the proxy target, project folder, knowledge-base status, current plan, comment status, mock mode, and write policy. Then open `http://localhost:4000`.

## Folder layout

| Folder | Contents |
|---|---|
| `proxy/` | The intermediate proxy server |
| `overlay/` | Scripts injected into the page (`locator.js` holds the element-finding rules; the check script uses the same file) |
| `scripts/` | Check, generate, and snapshot commands |
| `example/` | A sample project folder |

Inside the project folder (`PROJECT_DIR`):

| Path | Contents |
|---|---|
| `specs/` | Per-screen element definitions of the develop spec. `generated/` is overwritten by `npm run gen`. Screen specs for a plan are not here but in each demo branch's `docs/화면정의서/` |
| `mocks/` | Fake responses (`routes.yaml` holds the rules). `recorded/` holds captured responses and is not committed |
| `snapshots/` | Saved versions of the spec set |
| `plans.yaml` | The list of plans |

For a new project, copy `example/` into that project's planning-docs repository and point `PROJECT_DIR` at it. Do not put it in the front-end repository: live-spec only reads it.
Add `<project folder>/mocks/recorded/` to that repository's `.gitignore`. The `.env` with your token stays on the tool side only.
Write `repo` and `decisions` in `plans.yaml` as absolute paths. Relative paths are resolved against the tool folder, not against `plans.yaml`.

For problems, see [Troubleshooting](troubleshooting.md).
