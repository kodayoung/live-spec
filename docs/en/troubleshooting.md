# Troubleshooting

[한국어](../setup.md#자주-생기는-문제) | **English**

**The page does not load and the message says the front-end dev server is off (`프론트 개발 서버 … 가 꺼져 있습니다`).**
Start the dev server in the front-end repository first (for example `pnpm dev`) and reload. live-spec is only a proxy in front of it, and `FRONT_URL` must point at it.

**`npm run setup` shows a red ✗ about `KB_DIR`.**
It means there is no knowledge base (`KB_DIR`) and no saved snapshot, so specs that rely on a knowledge base would have no descriptions. With the bundled `example/` the specs carry their own descriptions, and `npm run dev` works anyway. Yellow `▲` items never block startup.

**A button or screen I want to look at is missing.**
live-spec fakes *data*, not *screens*. To see a feature, **run the front-end server from the branch that contains it**. Each worktree needs its own `pnpm install`.

**A panel item shows "화면에 없음" ("not on screen"), meaning its element cannot be found.**
The screen has changed and no longer matches the spec item. Run `npm run check -- "<menu> >"` to produce a list; it is written to `check-report.json`. For each "not found" or "several" element, fix that spec's `locator`: try `role` + `name` (the text visible on the screen) first; if the same text appears in several places, narrow it with `within`; if that still fails, use `css`.
If you edited a file inside `specs/generated/`, move it directly under `specs/`, or the next `npm run gen` overwrites it. After fixing, run the same command again to confirm.

**`npm run check` cannot log in, or reports every screen after the login as missing.**
It needs your own test account in `CHECK_ID` and `CHECK_PW`, and it assumes the login screen is `/login` with `아이디` (ID) and `비밀번호` (password) inputs and a `로그인` (log in) button. If Chrome is not installed for Playwright, run `npx playwright install chromium` once.

**`npm run check` says the tool is not running.**
Start `npm run dev` in another terminal first; the check drives the page through the tool.

**Results get worse the more screens I check.**
Check one menu at a time (`npm run check -- --list` shows the menus). Running dozens of screens at once slows the page down and healthy elements get reported as "not found".

**The comment panel says "깃랩 코멘트가 꺼져 있습니다" (GitLab comments are off).**
Check `GITLAB_URL`, `GITLAB_TOKEN`, and `GITLAB_PROJECT_ID` in `.env`. `npm run setup` tells you which one is empty.

**I posted a comment but it does not appear in the list, or the tool says "라벨이 붙지 않았습니다" (labels were not attached).**
Your role in the project is below Reporter (for example Guest), so GitLab dropped the issue's labels and the list filters it out. The issue was created, so do not post it again; ask for Reporter or higher. Changing `GITLAB_LABELS` has the same effect on old comments: they were created with the old labels and are no longer shown.

**The comment author is not me.**
Another account's token is being used, usually from an environment variable on your machine. Put your own token in `GITLAB_TOKEN` in `.env` and restart the tool. Setting `GITLAB_EXPECTED_USER` to your username makes the tool warn you at startup.

**Mocks do not take effect.**
Check that `MOCK_MODE` in `.env` is not `off`. It must be `partial` for only the rules in `mocks/routes.yaml` to answer with fake data. Rules are matched top to bottom and the first match wins, so enable only the case you want to see for a given address.

**Mocks return 503 and warn in the console.**
`MOCK_MODE=all` answers every API from `routes.yaml` or recorded responses (`mocks/recorded`); an API with neither gets 503. Record the responses first with `MOCK_MODE=record`, or add a rule.

**A write request (POST, PUT, DELETE) is blocked with 403.**
`WRITE_POLICY=block` is set. Add a mock for it in `mocks/routes.yaml`, or add the path to `AUTH_PASS_PATHS` if it is a login, logout, or session call.

**A share link shows "오류가 발생했습니다" ("an error occurred") on some screens.**
Those screens have no recorded responses. Run the tool with `MOCK_MODE=record`, visit each screen once, and publish again.

**`npm run bundle` skips a plan.**
The plan's worktree has no `pnpm install`, or the `repo` path in `plans.yaml` is wrong. Use absolute paths in `plans.yaml`; relative ones are resolved against the tool folder.
