# Glossary: Korean terms and UI labels

live-spec's UI, sample project, and source comments are in Korean. This page maps what you will see to what it means. Labels are quoted as they appear on screen.

## Concepts

| Korean | English | Meaning |
|---|---|---|
| 기획 도구 | planning tool | What this project is. The UI sometimes calls itself this instead of "live-spec" |
| 화면정의서 | screen spec | The document describing each element on a screen. Shown in the side panel; stored as YAML |
| 스펙 | spec | One YAML file in `specs/` (one screen or one screen state) |
| 항목 | item | One element described in a spec (a button, an input, a heading) |
| 기획 건 | plan | One planned change, tied to one front-end branch and listed in `plans.yaml`. A "plan" in these docs always means this |
| 갈래 | branch | The front-end branch or worktree a plan is built on |
| 기획안 | the (current) spec set | The whole set of specs. "develop 기획안" is the spec set for the current product |
| 기획안 KB / 지식 베이스 | knowledge base (KB) | JSON files of per-screen descriptions extracted from Figma planning documents. Optional |
| 프로젝트 폴더 | project folder | Folder holding `specs/`, `mocks/`, `snapshots/`, and `plans.yaml`. Set with `PROJECT_DIR` |
| 목업 | mock | A fake API response that stands in for a backend endpoint |
| 스냅샷 / 보관본 | snapshot | A saved version of the whole spec set (`npm run snapshot`) |
| 공유 링크 | share link | A static bundle published to GitLab Pages so that colleagues can view a plan without installing anything |
| 코멘트 | comment | A note pinned to an element or region of the screen; stored as one GitLab issue |
| 해결 | resolve | Mark a comment done; closes its GitLab issue |
| 확인 순서 | check order | A per-plan checklist of what to click, and in what order |
| 위치 / 요소 | location / element | The spot a comment or spec item refers to |
| 메뉴 | menu | The first segment of a route, mapped to a name with `MENU_ROUTES`; becomes the `메뉴::…` label |

## Buttons and labels

| Korean | English | Where |
|---|---|---|
| 코멘트 달기 | Add comment | Bottom-right button; turns on comment mode |
| 코멘트 모드 끝내기 | End comment mode | The same button while comment mode is on |
| 화면정의서 보기 / 화면정의서 닫기 | Open / close spec panel | Bottom-right button |
| 바뀐 곳 N | N changed places | The same button while viewing a plan that changes this screen |
| 바뀐 곳 없음 | Nothing changed | The same button on a screen the plan does not touch |
| 도구 개선 요청 | Tool improvement request | Bottom-left button; sends feedback about live-spec to the project in `KIT_GITLAB_PROJECT` |
| 화면정의서 / 코멘트 / 확인 순서 | Spec / Comments / Check order | Panel tabs |
| 공유 링크에 올리기 | Publish share link | Panel button (tool only): runs the bundle and deploy |
| 코드 받기 | Get code | Share-link panel button: downloads the plan's `.patch` |
| 이 자리에 코멘트 | Comment here | In an expanded item |
| 답글 | Reply | On a comment |
| 해결 / 다시 열기 | Resolve / Reopen | On a comment |
| 담기 | Queue | In the composer: add to the pending list instead of posting |
| 바로 등록 | Post now | In the composer |
| 모두 등록 | Post all | In the pending list |
| 빼기 | Remove | In the pending list |
| 취소 / 닫기 | Cancel / Close | |
| 저장 | Save | In an edit box (Ctrl+Enter also saves) |
| 고치기 / 화면정의서 고치기 | Edit / Edit screen spec | In-panel editing (tool only) |
| 이 자리 화면 캡처도 함께 올리기 | Also upload a screenshot of this spot | Checkbox in the composer |
| 캡처 | Capture | Link to the screenshot attached to a comment |
| 깃랩 계정으로 로그인 | Sign in with GitLab account | Share links, before commenting |
| 깃랩 #N 열기 | Open GitLab #N | Link from a comment to its issue |
| 화면에 없음 | Not on screen | Tag on a spec item whose element cannot be found |
| 기존 기획안 항목 | Existing spec items | Folded group of develop's items on a plan's screen |
| 이 화면에서 바뀌는 곳 | What changes on this screen | Summary at the top of the panel when viewing a plan |
| 추가 / 변경 / 그대로 | Added / Changed / Unchanged | Badges on plan items |
| 개정 이력 | Revision history | Folded section at the top of the spec tab |
| 미해결 | Unresolved | Count badge on comments |
| 해결된 코멘트 N건 | N resolved comments | Folded list in a composer |

## Spec file fields (`specs/*.yaml`, plan specs)

| Field | English | Notes |
|---|---|---|
| `screen` | screen id (in `specs/`) or panel title (in plan specs) | |
| `route` | the page address the spec applies to | |
| `title` | name shown in the panel header | |
| `elements` | the list of items | |
| `locator` | how to find the element on the page | `role` + `name` first, then `within` to narrow, `css` as a last resort |
| `description` | rules, one per line starting with `: ` | |
| `states` | extra behaviours (empty, error, ...) | |
| `plans` | which plans this spec belongs to | Required in plan specs |
| `change` | `추가` / `변경` / `그대로` | |
| `now` | how develop works today | |
| `dev`, `why` | developer checks; the reason for the decision | |
| `merged` | existing items merged into this spec | |
| `intro` | page description | |
| `view`, `open` | name of a detail panel and how to open it | |

Mock rule fields (`mocks/routes.yaml`): `name`, `method`, `path`, `file`, `status`, `delay`, `enabled`.

## Console and error messages

The console output is Korean too. The ones you will meet first:

| Message (excerpt) | Meaning |
|---|---|
| `프론트 개발 서버(…)가 꺼져 있습니다` | The front-end dev server at `FRONT_URL` is not running. Start it, then reload |
| `깃랩 코멘트가 꺼져 있습니다. .env에 … 을 넣어 주세요` | Comments are off because the named `.env` variable is empty |
| `기획안 KB: 꺼짐` | No knowledge base is configured and no snapshot exists |
| `기획 건: <slug>` | The plan the tool recognised for the current `FRONT_REPO` |
| `라벨이 붙지 않았습니다` | The issue was created but GitLab dropped the labels: your role must be Reporter or higher |
| `못 찾음` / `여러 개` | During `npm run check`: the spec item's element was not found / matched several elements |
