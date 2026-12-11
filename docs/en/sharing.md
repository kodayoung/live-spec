# Plans and share links

[한국어](../sharing.md) | **English**

You cannot ask colleagues to install the whole tool, so there is a separate way to look at a plan through **a single URL**.

```bash
npm run bundle     # builds each plan's screens into public/
npm run deploy     # publishes to GitLab Pages (GitHub Pages with COMMENT_PROVIDER=github)
```

Colleagues open the address with **no install and no clone**.

`npm run deploy` overwrites the `pages` branch of the repository named by `PAGES_REPO` in `.env`. The link becomes that repository's Pages address.
Because this is where planning content is viewed, point it at the repository that holds the planning documents and comment issues. If empty, it publishes to the tool's own repository.
Changing the repository changes the link address, so update `PAGES_URL` and the GitLab application's Redirect URI to the new address and bundle again.

## Several plans in one link

Each plan has a different front-end branch, and different branches are **different programs**, so they cannot be merged into one.
Each plan therefore gets its own place under the address, and you switch between them with the **plan picker** in the panel header. There is still one link.

```yaml
# plans.yaml
- slug: new-feature                 # name used in the address → /new-feature/
  title: 새 기능 기획                # name shown in the panel ("new feature plan")
  repo: C:/…/feat-new-feature       # worktree of that branch
  start: /settings                  # screen opened when this plan is chosen
```

`npm run bundle` builds each branch for you (1–2 minutes per plan). If a worktree has not had `pnpm install`, that plan is skipped and you are told. `npm run bundle -- --skip-build` rebuilds only plans whose worktree commit differs from the last build. Worktrees with uncommitted changes are rebuilt every time.
Old builds without a recorded build commit (`.builds/{slug}.sha`) are reused as they are; to force a fresh build, delete `.builds/{slug}`.

To get edits to the plan or the demo code into the link, run one line: `npm run share` (rebuilds only what changed, then publishes).

**A plan's screen specs are written inside the demo branch.** They live in the branch's `docs/화면정의서/{branch}/` (for example demo/feat-b → `docs/화면정의서/feat-b/`). The folder name `화면정의서` means "screen specs".
When you change a screen in a planning session, you change that screen's spec in the same commit. The tool only reads this folder and shows it as the panel, number pins, and comments.
Write specs only for the screens the plan touches.

1. List the plan in `plans.yaml`. A branch that is not listed behaves like develop: spec numbers appear on every screen.
2. Whenever you change a screen, write or edit that screen's spec file in `docs/화면정의서/{branch}/`. Always put `plans: [plan]` at the top, write it together with the existing spec items, and set `merged: true`. Write `now` as develop's current behaviour.
3. Write the check order in `확인순서.yaml` ("check order") in the same folder.

The folder is split by branch name so that when a branch stacked on another (feat-b on top of feat-a) is merged, files of the same name (`확인순서.yaml`, `목록.yaml`) do not collide.
A file without `plans:` is skipped with a warning, because the tool cannot tell which plan it belongs to. The share bundle refuses to build while such files or broken YAML exist.
A commit that only edits specs does not rebuild the demo screens.

For a branch added after its screens are finished, run `git diff --stat develop...HEAD` to see which files the branch touched and pick out the screens (routes).
Shared demo files (the check-order box and the like) are excluded. A branch started on top of another demo branch (feat-b on feat-a) is compared with that branch instead of develop; comparing with develop would mix in the earlier branch's changes.

On a screen the plan does not touch, the tool shows "nothing changed" by itself and lists the screens the plan does change. If the plan has no specs at all, develop's spec numbers appear as before.

**Plans that share an address.** Demos use the same addresses as each other and as develop (such as `/settings`). Specs in a branch folder are visible only in that plan and are listed before develop's items in the panel. Even when an earlier branch's specs come along into a branch stacked on it, files whose `plans:` names a different plan are skipped.
Specs in the project folder's `specs/` (such as `generated/`, made from the knowledge base) are visible in every plan.

A plan's specs follow the shape of Figma's description column. **One screen state = one spec file** (like one Figma frame). A page and a detail panel opened on top of it get separate files even at the same address, each numbered from 1. Numbers follow reading order on the screen (top to bottom, left to right). When a value chosen on one page changes the fields, only split the files and continue the numbering (for example common 1–9, option A 10–17, option B 18–21).

| Field | Meaning |
|---|---|
| `screen` | Title in the panel header (`작업 > 작업 목록 > 작업 상세`, i.e. Tasks > Task list > Task detail) |
| `view`, `open` | Detail-panel or dialog specs only: the name of that screen and how to open it. When it is not visible right now, a yellow box says "N places change if you open this" |
| `intro` | Page description: what the screen is, and rules common to the screen |
| `change` | `추가` (added), `변경` (changed), `그대로` (unchanged). Used for the number colour, badge, and header summary |
| `now` | How develop works today |
| `description` | Rules, written as lines starting with `: ` |
| `dev`, `why` | Things for developers to verify; a folded "why it was decided this way" |
| `merged` | When `true`, the existing spec items are merged into this spec. develop's spec items for the same address are removed from the panel (so only one set of numbers remains) |

For an example, see `목록.yaml` (page) and `상세.yaml` (detail panel) in `docs/화면정의서/feat-a/`.

**House style for specs.** The conventions below match the description column of the Figma planning documents. They are written for Korean text (they are about Korean sentence endings); if your specs are in English, keep the spirit: short, one rule per line, noun-phrase endings.

- An item name is the on-screen text plus the kind of element: `[2] 설정 초기화 버튼` (settings reset button), `[6] 연동 필드 드롭다운 (필수)` (integration field dropdown, required).
- The first line of `description` is a one-line summary: what it is and what it does (`: 탭 전체 설정을 기본값으로 되돌리는 버튼`, "a button that resets the whole tab to defaults").
- One rule per line, each starting with `: ` and ending in a noun phrase: `노출` (shown), `활성` (enabled), `비활성` (disabled), `이동` (navigates), `유지` (kept), `가능` (possible), `안 됨` (not allowed). Do not end with a full predicate such as `~다`.
- Conditions are written as `~ 시,` ("when ~,"): `: 클릭 시, [모달1] 설정 초기화 확인 노출` ("on click, shows [Modal 1] reset confirmation"). Defaults: `: 기본값 - OFF`.
- On-screen text (toasts, notices, tooltips) goes inside “ ” exactly as shown, together with where and how it appears (`… 토스트 노출`, "toast shown").
- Buttons are `[저장하기]` (Save); on-screen words or values go in 'single quotes'. Join lists with ` / `.
- The first line of `intro` says what screen it is (`작업 목록 페이지`, "task list page"), followed by `: ` lines for rules common to the screen.
- `now` describes develop's current behaviour briefly (`탭마다 하나씩 있고 탭 단위로 저장`, "one per tab, saved per tab").
- `why` takes the form `: 기본값 OFF 이유 - …` ("why the default is OFF - …"). Rejected options end with `… 안은 제외` ("… option excluded"). Do not write review dates (dates belong in the planning repository's `decisions.md`).
- Check orders use the same style: `do` ends in `~하기` or `~ 클릭`; `see` uses noun-phrase endings.

**Check order.** Put a file with `guide:` in the spec folder and a check-order tab appears in the panel; without one there is no tab. Under per-screen groups (`screens`), each step has one line of what to do (`do`) and a few lines of what to look for (`see`). Example: `docs/화면정의서/feat-a/확인순서.yaml`.

To view a demo plan on your own machine, start `pnpm dev` in that worktree, point `FRONT_REPO` in `.env` at that worktree, and restart `npm run dev`. On startup the console prints which plan it understood, as in `기획 건: new-feature`.

## Comments use each person's own account

The link does not contain a token. If it did, anyone with the link could write to GitLab as that account.
Instead, **each viewer signs in once with their own GitLab account**, and comments are written with a credential that lives only in that person's browser. The author is recorded correctly as themselves.

**Resolving comments (closing and reopening issues) is limited to the accounts in `GITLAB_RESOLVERS`** in `.env` (if empty, the one account in `GITLAB_EXPECTED_USER`). Others see no resolve button and can only reply. Closing an issue directly in GitLab follows GitLab's own permissions, which the tool cannot prevent.

For this to work you must register an application in GitLab **once**.

GitLab → profile → **Edit profile** → **Applications** → new application

| Field | Value |
|---|---|
| Name | `기획 도구` ("planning tool") |
| Redirect URI | The published link address: the address shown under **Deploy → Pages** of the `PAGES_REPO` repository (for example `http://project-xxxxxx.gitlab.example.io/`) |
| Confidential | **Untick** |
| Scopes | `api` |

> `Confidential` must be unticked. A browser cannot hold a secret, so sign-in uses a flow that needs none (PKCE).

After registering, put the **Application ID** shown into `.env` and bundle again.

```
GITLAB_OAUTH_CLIENT_ID=<Application ID>
PAGES_URL=<exactly the same address as the Redirect URI>
```

## Using GitHub

Set `COMMENT_PROVIDER=github` in `.env` before baking, and the share link uses GitHub. The bundle and what viewers see stay the same; the differences are below.

**Where it is published.** `npm run deploy` pushes the bundle to the `pages` branch of the `PAGES_REPO` repository, under a `docs/` folder. Configure the repository once:

GitHub → repository → **Settings** → **Pages** → Source: **Deploy from a branch** → Branch: `pages`, folder: `/docs`

- The link only works at the **root of a domain**, because the bundle uses root paths such as `/__spec/` and `/{plan}/`. Use a `<owner>.github.io` repository (user or organization site) or attach a custom domain. A project path such as `<owner>.github.io/<repo>/` does not work, and `npm run bundle` warns when `PAGES_URL` looks like one.
- On free plans GitHub Pages is available for public repositories only. Private repositories need a paid plan, and even then the Pages site itself is public (except private Pages on Enterprise Cloud).
- `patches/` (the **코드 받기** files) sits outside `docs/`, so it is not served by Pages. The panel downloads it through the GitHub API, so only people who can read the repository get it. In a public repository that means everyone.
- The bundle includes `.nojekyll` so that Jekyll does not drop the `__spec/` folder.

**Comments use each person's own token.** GitHub's OAuth token exchange requires a client secret and does not accept browser (CORS) requests, so a serverless link cannot sign people in the way the GitLab flow does.
Instead, each viewer clicks **깃허브 토큰 넣기** in the panel and pastes their own token once. It stays in that browser tab (sessionStorage) and is never part of the bundle. Comments are attributed to the viewer.

GitHub → Settings → Developer settings → **Fine-grained personal access tokens** → new token

| Field | Value |
|---|---|
| Repository access | Only the `GITHUB_REPO` repository (plus `KIT_GITHUB_REPO` for feedback and `PAGES_REPO` for code downloads) |
| Permissions | **Issues: Read and write**. Add **Contents: Read and write** to upload screenshots |
| Expiration | Short (the review period) |

- Adding labels requires Triage or higher on that repository. Without it the issue is created without labels, and the panel says so.
- Only the accounts in `GITHUB_RESOLVERS` can resolve comments (close or reopen the issue). Empty means `GITHUB_EXPECTED_USER`, and if that is empty too, anyone.
- Screenshots are committed as PNG files to the `GITHUB_CAPTURE_BRANCH` branch, as in the local tool. Without Contents write access only the text is posted.

`GITLAB_OAUTH_CLIENT_ID` is not used. Keep `PAGES_URL`; it is used for the screen link in issue bodies.

## Handing code over to front-end developers

The **코드 받기** ("get code") button in the share-link panel header downloads the front-end code a plan changed as `{plan}.patch`.
Nothing is needed on the planning side: `npm run share` creates the file for every plan and publishes it alongside.

```bash
git switch develop                    # in the front-end repository
git apply --3way notice-list.patch    # or read it and copy the changes by hand
```

- The patch is made **against develop, in one piece.** A branch stacked on an earlier branch has mixed history, so the earlier plan's changes cannot be separated out and come along. Branch from develop for each plan and apply one file per branch. Applying two files from the same line one after another onto a single branch fails entirely because of overlapping files.
- Only committed work is included. The specs (`docs/화면정의서/`) and files newly created by the branch whose name contains `demo` (fake data, the check-order box, the review demo box) are left out because they do not belong in the product. Edits to demo files that already existed in develop are kept.
- Product files (`main.tsx`, `*.api.ts`, and so on) keep the lines that were added to bring the demo up. Which files and how many lines is written at **the top of the downloaded file** (developers do not read the README). Import lines that point at the excluded demo files also show up as build errors after applying.
- The file is kept outside the public folder (`public/`) and handed out only through the GitLab API. Knowing the link is therefore not enough: after signing in to GitLab you need to be **Reporter or higher on the planning repository (`PAGES_REPO`)**. As a Guest you see "Reporter 이상 권한이 있어야 합니다" (Reporter or higher required).
- The button does not appear for the develop plan or in a tool started with `npm run dev`.

## Share link versus the tool

| | Tool (`npm run dev`) | Share link |
|---|---|---|
| Needs | Node and the front-end repository | Just a browser |
| Screen data | Real backend | **Only responses recorded in advance** |
| Spec | Latest every time you start | As of when it was baked |
| Comments | Yes | Yes (sign in once) |

## Failure states you can click through on the link

A spec may say "if the file cannot be read, show a notice", but **you only know it really does by clicking.**

If `mocks/routes.yaml` lists several cases for the same address, the person who received the link can **pick one from the mock picker in the panel header**: success → corrupted file → key mismatch → unknown error → 3-second loading. Choosing reloads the page.

```yaml
- name: 공지 목록 · 성공                   # before the middle dot = group, after = case name ("notice list · success")
  method: GET
  path: /api/example/notices
  file: example/notices.json
  enabled: true                            # what you see when the link is first opened

- name: 공지 목록 · 서버 오류               # "notice list · server error"
  method: GET
  path: /api/example/notices               # same address = same group
  file: example/error.json
  status: 500
  enabled: false                           # shipped in the link, shown only when picked
```

> There is no need to bake and publish again to show a failure screen: every case is shipped.

> **Screens without recorded responses show "오류가 발생했습니다" ("an error occurred").** Start the tool with `MOCK_MODE=record` in `.env` and walk through those screens once; the responses are collected automatically. On your own machine, `MOCK_MODE=all` answers from the recorded responses, so you can view screens without logging in to the test server.

The rule fields of `mocks/routes.yaml` (`name`, `method`, `path` with an optional trailing `*`, `file`, `status`, `delay`, `enabled`) are explained in the comments at the top of `example/mocks/routes.yaml`.
