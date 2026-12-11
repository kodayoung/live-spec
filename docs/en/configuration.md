# Configuration reference

All configuration is read from `.env` in the tool folder (copy `.env.example`, or let `npm run setup` do it). Real environment variables work too, with one exception: for the GitLab variables, **a value in `.env` wins over an operating-system environment variable of the same name**, so that a stray token from another account on your machine cannot be used by accident.

Lines starting with `#` are comments. Leave a variable empty to use its default.

## Required

| Variable | Default | Description |
|---|---|---|
| `FRONT_URL` | `http://localhost:3000` | Front-end dev server that live-spec proxies to |
| `PORT` | `4000` | Port live-spec listens on. It binds to `127.0.0.1` only |
| `PROJECT_DIR` | `example` | Project folder containing `specs/`, `mocks/`, `snapshots/`, and `plans.yaml`. Keep it outside the front-end repository |

## Where descriptions come from

You need one of the two, unless your specs carry their own descriptions (as `example/` does).

| Variable | Default | Description |
|---|---|---|
| `KB_DIR` | empty | The knowledge base's `kb` folder (one JSON file per screen). Comma-separated for several folders; when the same screen appears more than once, the most recently extracted wins |
| `SNAPSHOT` | latest | Which saved snapshot in `<PROJECT_DIR>/snapshots/` to use when there is no `KB_DIR`. The toolbar dropdown can switch versions |

## Optional

| Variable | Default | Description |
|---|---|---|
| `FRONT_REPO` | empty | Path of the front-end repository (worktree) you are viewing. Shows the branch name in the toolbar and stamps comments with branch and commit |
| `CAPTURE_MAP` | empty | Map from page IDs to screen routes, read by `npm run gen`. Only needed with a knowledge base |
| `MOCK_MODE` | `partial` | `off`: everything goes to the real backend. `partial`: only rules in `mocks/routes.yaml` are faked. `all`: every API is faked, using `routes.yaml` first and then recorded responses (`mocks/recorded`); with neither, it answers 503 and warns in the console. `record`: forward to the real backend and write the responses down |
| `WRITE_POLICY` | `pass` | What to do with write requests (POST, PUT, DELETE, ...) that no mock catches: `pass` forwards them, `warn` forwards and prints a `[쓰기]` warning, `block` answers 403. Paths in `AUTH_PASS_PATHS` always pass. An unknown value behaves like `block` and prints a warning |
| `API_PREFIXES` | `/api` | Leading path segments that identify data requests. Comma-separated |
| `AUTH_PASS_PATHS` | empty | Login, logout, and session-check API paths that always pass, even with `WRITE_POLICY=block`. Comma-separated, for example `/api/auth/login,/api/auth/logout,/api/auth/session` |
| `MENU_ROUTES` | empty | `first-path-segment=menu name` pairs, for example `dashboard=대시보드,settings=설정`. The menu name becomes the `메뉴::…` label on comment issues. Routes not listed become `기타` ("other") |
| `ALLOWED_API_HOSTS` | empty | Backend hosts the front end may talk to (port optional). When set, `npm run setup` warns if the front end's API address points anywhere else, such as production |
| `FRONT_API_ENV_KEYS` | empty | Names of the front-end environment variables `npm run setup` reads the backend address from (Vite projects only), for example `VITE_API_URL`. Empty skips that check |
| `ISSUE_LINKS` | empty | `TAG=GitLab project URL` pairs, for example `FE=https://gitlab.example.com/group/frontend,BE=…`. Commit messages containing `FE#123` become issue links, and issue URLs inside spec text are shortened to `FE#123` |

## Comments (GitLab)

Without these, only comments turn off. Create the token with **your own** account; see [Setup](setup.md#4-create-a-gitlab-token-only-if-you-use-comments).

| Variable | Default | Description |
|---|---|---|
| `GITLAB_URL` | empty | GitLab address, for example `https://gitlab.example.com` |
| `GITLAB_TOKEN` | empty | Your personal access token |
| `GITLAB_PROJECT_ID` | empty | Project (ID or path) that stores comment issues |
| `GITLAB_LABELS` | empty | Labels always added to comment issues, comma-separated. The panel's comment list is filtered by them too, so changing this hides comments created with the old labels |
| `GITLAB_EXPECTED_USER` | empty | Your GitLab username. Warns at startup and on the first comment if the token belongs to someone else. Empty means no check |
| `GITLAB_RESOLVERS` | empty | GitLab usernames allowed to resolve comments (close and reopen issues) from a **share link**, comma-separated. Empty falls back to `GITLAB_EXPECTED_USER`; if that is empty too, anyone may. Others see no resolve button |
| `KIT_GITLAB_PROJECT` | empty | Project that receives the feedback sent with the bottom-left **도구 개선 요청** ("tool improvement request") button, labelled `개선요청`. Empty hides the button. The token (or, on a share link, the viewer's account) must be able to create issues there as well |

Comments are stored one issue per comment, labelled `화면코멘트` ("screen comment") and `메뉴::<menu>`.

## Comments (GitHub)

Set `COMMENT_PROVIDER=github` to file comments as GitHub issues instead of GitLab issues. Share links and the remote knowledge base follow the same setting. See [Setup](setup.md#4-2-create-a-github-token-only-if-comments-go-to-github-issues).

| Variable | Default | Description |
|---|---|---|
| `COMMENT_PROVIDER` | `gitlab` | `gitlab` or `github`. Any other value turns comments off |
| `GITHUB_TOKEN` | empty | Your personal access token |
| `GITHUB_REPO` | empty | Repository that stores comment issues, as `owner/repo` |
| `GITHUB_URL` | `https://github.com` | GitHub Enterprise Server address. The API is `<address>/api/v3` |
| `GITHUB_LABELS` | empty | Labels always added to comment issues, comma-separated. The panel's comment list is filtered by them too |
| `GITHUB_EXPECTED_USER` | empty | Your GitHub username. Warns if the token belongs to someone else. Empty means no check |
| `GITHUB_CAPTURE_BRANCH` | `live-spec-captures` | Branch that screenshots are committed to (GitHub's API cannot attach files to issues) |
| `GITHUB_RESOLVERS` | `GITHUB_EXPECTED_USER` | GitHub usernames (comma-separated) allowed to resolve comments on a share link. Empty with no expected user means anyone |
| `KIT_GITHUB_REPO` | empty | Repository (`owner/repo`) that receives **도구 개선 요청** feedback. Empty hides the button |

## Remote knowledge base (GitLab)

When `GITLAB_URL` and `GITLAB_TOKEN` are set and a project is known, live-spec fetches the newest `*.json` snapshot from a GitLab repository every five minutes (file names are dates, so name order is time order) and keeps the last copy in `.cache/kb-remote.json` so it still works offline. The token needs the `Repository: Read` permission.

| Variable | Default | Description |
|---|---|---|
| `KB_GITLAB_PROJECT` | `GITLAB_PROJECT_ID` | Project that holds the snapshots |
| `KB_GITLAB_PATH` | `snapshots` | Folder in that project |
| `KB_GITLAB_BRANCH` | `main` | Branch to read |

## Remote knowledge base (GitHub)

With `COMMENT_PROVIDER=github`, the same fetch reads from a GitHub repository instead. The token needs **Contents: Read** on that repository.

| Variable | Default | Description |
|---|---|---|
| `KB_GITHUB_REPO` | `GITHUB_REPO` | Repository (`owner/repo`) that holds the snapshots |
| `KB_GITHUB_PATH` | `snapshots` | Folder in that repository |
| `KB_GITHUB_BRANCH` | default branch | Branch to read |

## Share links (`npm run bundle`, `npm run deploy`)

Nothing here is secret; these values are baked into the published bundle. See [Plans and share links](sharing.md).

| Variable | Default | Description |
|---|---|---|
| `GITLAB_OAUTH_CLIENT_ID` | empty | Application ID of the GitLab application registered for sign-in. Without it, comments are off on the share link |
| `PAGES_URL` | empty | The published link address. Must match the GitLab application's Redirect URI character for character |
| `PAGES_REPO` | the tool's own remote | Repository that `npm run deploy` overwrites the `pages` branch of (a `git push` target). Choose the repository that holds the planning documents and comment issues |
| `PAGES_TITLE` | `기획 검토` | Title of the share link's first screen ("planning review") |

## Screen check (`npm run check`)

| Variable | Default | Description |
|---|---|---|
| `CHECK_ID`, `CHECK_PW` | empty | Your own test-account credentials, used to log in so screens behind the login can be checked |
