# 설치와 설정

**한국어** | [English](en/setup.md)

## 1. 준비물

- **Node 22 이상** ([nodejs.org](https://nodejs.org))
- **프론트 레포**가 이미 받아져 있고 `pnpm dev` 가 도는 상태
- **기획안 KB** (피그마 기획안을 추출한 `kb` 폴더) 가 받아져 있을 것
- **프로젝트 폴더**. 처음 붙이는 프로젝트면 `example/` 을 그 프로젝트의 기획 문서 저장소에 복사해 시작합니다

## 2. 설치

```bash
npm install
npm run setup
```

`npm run setup` 은 **고쳐주지 않고 무엇이 왜 필요한지만 알려줍니다.** 설정 경로가 환경마다 다르기 때문입니다.
빨간 `✗` 가 없으면 시작할 수 있습니다.

## 3. `.env` 채우기

`npm run setup` 이 `.env` 를 만들어 둡니다. 본인 PC 에 맞게 고치세요.

| 항목 | 무엇 | 없으면 |
|---|---|---|
| `FRONT_URL` | 프론트 개발 서버 주소 (보통 `http://localhost:3000`) | 화면이 안 뜹니다 |
| `PROJECT_DIR` | 프로젝트 폴더 경로. 이 문서에 나오는 `specs/` `mocks/` `snapshots/` `plans.yaml` 은 모두 이 폴더 안입니다 | 도구 안 `example/` 을 읽습니다 |
| `KB_DIR` | 기획안 KB 폴더. **쉼표로 여러 곳** 적을 수 있습니다 | 설명이 안 뜹니다 |
| `FRONT_REPO` | 지금 보고 있는 프론트 레포(워크트리) 경로 | 패널에 브랜치가 안 뜹니다 |
| `CAPTURE_MAP` | KB 의 `capture-map.json` | `npm run gen` 이 안 됩니다 |
| `CHECK_ID` / `CHECK_PW` | 본인 테스트 서버 계정 | `npm run check` 가 로그인 뒤 화면을 못 봅니다 |
| `COMMENT_PROVIDER` | 코멘트를 남길 곳. `gitlab`(기본) 또는 `github`. 깃허브는 이 PC 에서 띄운 도구의 코멘트만 됩니다 (아래 4-2) | 깃랩 |
| `GITLAB_TOKEN` | **본인** 깃랩 토큰 (아래). 깃랩을 쓸 때 | 코멘트만 꺼집니다 |
| `GITLAB_PROJECT_ID` | 코멘트를 저장할 깃랩 프로젝트 | 〃 |
| `GITLAB_LABELS` | 코멘트 이슈에 늘 함께 붙일 라벨 (예: `제품::내제품`, 쉼표로 여러 개). 패널 코멘트 목록도 이 라벨로 필터링하니 바꾸면 예전 코멘트가 안 보입니다 | `화면코멘트`·`메뉴::…` 라벨만 붙습니다 |
| `GITLAB_EXPECTED_USER` | 본인 깃랩 아이디. 코멘트 작성자가 이 계정이 아니면 경고합니다 | 확인하지 않습니다 |
| `KIT_GITLAB_PROJECT` | 왼쪽 아래 **도구 개선 요청** 버튼의 글을 이슈로 남길 기획 도구 저장소 (라벨 `개선요청`). 토큰이 이 프로젝트에도 `Work Item: Create` 권한이 있어야 합니다 | 버튼이 안 뜹니다 |
| `GITHUB_TOKEN` | **본인** 깃허브 토큰 (4-2). `COMMENT_PROVIDER=github` 일 때 | 코멘트만 꺼집니다 |
| `GITHUB_REPO` | 코멘트를 저장할 저장소 `owner/repo` | 〃 |
| `GITHUB_URL` | 사내 설치형(GitHub Enterprise Server) 주소 | `https://github.com` |
| `GITHUB_LABELS` | 코멘트 이슈에 늘 함께 붙일 라벨 (쉼표로 여러 개). 바꾸면 예전 코멘트가 안 보입니다 | `화면코멘트`·`메뉴::…` 라벨만 붙습니다 |
| `GITHUB_EXPECTED_USER` | 본인 깃허브 아이디. 코멘트 작성자가 이 계정이 아니면 경고합니다 | 확인하지 않습니다 |
| `GITHUB_CAPTURE_BRANCH` | 화면 캡처를 커밋해 둘 가지 (4-2) | `live-spec-captures` |
| `GITHUB_RESOLVERS` | 공유 링크에서 코멘트를 해결 처리할 수 있는 깃허브 아이디 (쉼표로 여럿) | `GITHUB_EXPECTED_USER` 한 명, 그것도 비면 누구나 |
| `KB_GITHUB_REPO` · `KB_GITHUB_PATH` · `KB_GITHUB_BRANCH` | 깃허브에서 받아올 원격 지식 베이스의 저장소·폴더·가지 (`COMMENT_PROVIDER=github` 일 때) | `GITHUB_REPO` · `snapshots` · 저장소 기본 가지 |
| `KIT_GITHUB_REPO` | 깃허브로 쓸 때 **도구 개선 요청** 글을 남길 저장소 `owner/repo` (라벨 `개선요청`) | 버튼이 안 뜹니다 |
| `ISSUE_LINKS` | `FE=프론트 프로젝트 주소,BE=백엔드 프로젝트 주소`. 이력 탭 커밋 메시지의 `FE#123` 이 이슈 링크가 되고, 기획안 글 속 이슈 주소는 `FE#123` 으로 줄여 보입니다 | 글자·긴 주소 그대로 보입니다 |
| `MENU_ROUTES` | `주소첫조각=메뉴` 목록 (예: `dashboard=대시보드,settings=설정`). 코멘트 이슈의 `메뉴::…` 라벨이 됩니다 | 모든 코멘트가 `메뉴::기타` |
| `API_PREFIXES` | 데이터 요청 주소의 앞머리 (쉼표로 여러 개) | `/api` 만 |
| `AUTH_PASS_PATHS` | `WRITE_POLICY=block` 이어도 통과시킬 로그인·로그아웃·세션 확인 API 주소 | `block` 일 때 로그인도 막힙니다 |
| `PAGES_TITLE` | 공유 링크 첫 화면 제목 | `기획 검토` |
| `WRITE_POLICY` | 목업에 안 걸린 쓰기 요청: `pass` 그대로 / `warn` 경고 / `block` 막음. `AUTH_PASS_PATHS` 에 적은 주소만 늘 통과 | `pass` 로 동작합니다 |
| `ALLOWED_API_HOSTS` | 프론트가 붙어도 되는 백엔드 호스트 (포트는 붙여도 되고 안 붙여도 됨, 쉼표로 여러 개) | `npm run setup` 이 운영 서버 연결을 막지 못합니다 |
| `FRONT_API_ENV_KEYS` | `npm run setup` 이 백엔드 주소를 읽을 프론트 환경변수 이름 (vite 프론트, 쉼표로 여러 개. 예: `VITE_API_URL`) | 운영 서버 연결 점검을 건너뜁니다 |

> **`.env` 는 커밋되지 않습니다.** 토큰·비밀번호는 여기에만 두세요.

**다른 프론트에 붙일 때.** 제품마다 다른 값은 위 `.env` 에 모았습니다. 코드에 남은 프론트 가정은 아래뿐이고, 맞지 않으면 그 기능만 조용히 빠집니다.

| 자리 | 가정 | 안 맞으면 |
|---|---|---|
| `overlay/overlay.js` 맨 위 CSS | 화면을 꽉 채우는 뿌리가 Tailwind `w-screen`, 오른쪽에 붙는 창이 `fixed right-0`·`inset-0`·vaul 서랍 | 패널을 열어도 화면이 안 좁아지고 패널이 일부를 덮습니다 |
| `scripts/check-specs.js` | 로그인 화면 `/login` 의 `아이디`·`비밀번호` 입력칸과 `로그인` 버튼 | `npm run check` 가 로그인을 못 합니다 |

## 4. 깃랩 토큰 발급 (코멘트를 쓸 때만)

**각자 본인 계정으로** 발급하세요. 남의 토큰을 쓰면 코멘트 작성자가 그 사람으로 찍힙니다.

깃랩 → 우측 상단 프로필 → **Edit profile** → **Access tokens** → 새 토큰

**Project access** 에서 코멘트를 저장할 프로젝트를 고르고, 아래 권한을 체크하세요.

| 권한 | 왜 |
|---|---|
| `Project: Read` | 프로젝트 확인 |
| `Work Item: Read` | 코멘트 읽기 |
| `Work Item: Create` | 코멘트·답글 등록 |
| `Member: Read` | `@` 멘션 자동완성 |
| `Label: Read` | 라벨 확인 |

발급한 값을 `.env` 의 `GITLAB_TOKEN=` 에 넣으세요.

> **프로젝트 권한은 Reporter 이상이어야 합니다.** 그보다 낮으면(Guest) 깃랩이 이슈의 라벨을 말없이 떼어 버려,
> 단 코멘트가 화면 목록에 나오지 않습니다. 도구는 이때 "라벨이 붙지 않았습니다" 라고 알려 줍니다.

> **Windows 주의.** PC 사용자 환경변수에 다른 계정의 `GITLAB_TOKEN` 이 이미 있을 수 있습니다.
> 도구는 `.env` 를 우선하도록 만들어 두었고, 첫 코멘트를 등록할 때 **실제 작성자가 누구인지 콘솔에 확인**해 줍니다.
> 본인 계정이 아니면 경고가 뜨니 그때 `.env` 를 확인하세요.

## 4-2. 깃허브 토큰 발급 (코멘트를 깃허브 이슈로 남길 때)

`.env` 에 `COMMENT_PROVIDER=github` 를 적으면 코멘트가 깃랩 대신 깃허브 이슈로 남습니다. 이슈 본문 모양, 라벨(`화면코멘트`, `메뉴::…`), 답글·해결(이슈 닫기·다시 열기), `@` 멘션은 깃랩과 같습니다.
공유 링크(`npm run bundle`, `npm run deploy`)와 원격 지식 베이스 받기도 이 값을 따라 깃허브를 씁니다. 공유 링크 쪽은 [공유 링크 · 깃허브로 쓰기](sharing.md#깃허브로-쓰기)를 보세요.
원격 지식 베이스를 받으려면 토큰에 그 저장소의 **Contents: Read** 권한도 더합니다.

**각자 본인 계정으로** 발급하세요. 깃허브 → Settings → Developer settings → **Fine-grained personal access tokens** → 새 토큰.
**Repository access** 에서 코멘트를 저장할 저장소(와 `KIT_GITHUB_REPO` 를 쓴다면 그 저장소)를 고르고 아래 권한을 줍니다.

| 권한 | 왜 |
|---|---|
| `Issues: Read and write` | 코멘트 읽기·등록·답글·해결, 라벨 붙이기 |
| `Contents: Read and write` | 화면 캡처를 커밋할 때만. 없으면 캡처만 빠지고 글은 올라갑니다 |
| `Metadata: Read` | 기본으로 따라옵니다 |

발급한 값을 `.env` 의 `GITHUB_TOKEN=` 에, 저장소를 `GITHUB_REPO=owner/repo` 에 넣으세요.
클래식 토큰이면 비공개 저장소는 `repo`, 공개 저장소는 `public_repo` 범위가 필요합니다.

> **저장소 권한은 Triage 이상이어야 합니다.** 그보다 낮으면 깃허브가 이슈의 라벨을 말없이 떼어 버려 단 코멘트가 목록에 나오지 않습니다.
> 도구는 이때 "라벨이 붙지 않았습니다" 라고 알려 줍니다. `@` 멘션 목록은 그 저장소에서 이슈를 맡을 수 있는 사용자입니다. 라벨(`화면코멘트`, `메뉴::…`)이 저장소에 없으면 쓰기 권한이 있을 때 처음 등록하면서 깃허브가 만들어 주고, 권한이 Triage 까지뿐이면 미리 만들어 두세요.

**화면 캡처는 어떻게 붙나.** 깃랩과 달리 깃허브 API 에는 이슈에 파일을 첨부하는 길이 없습니다(웹 화면의 끌어다 놓기만 됩니다).
그래서 저장소의 전용 가지(`GITHUB_CAPTURE_BRANCH`, 기본 `live-spec-captures`)에 PNG 를 커밋하고, 그 파일 링크를 이슈 본문 끝에 그림으로 붙입니다.
- 가지는 처음 캡처를 올릴 때 한 번 만듭니다. 기본 가지와 이어지지 않는 빈 가지라서 코드 이력·풀 리퀘스트에는 끼지 않습니다.
- 저장소가 공개면 캡처도 누구나 볼 수 있고, 비공개면 저장소 권한이 있는 사람만 봅니다.
- 캡처마다 커밋이 하나씩 쌓이고 저장소 용량을 씁니다. 정리하려면 그 가지를 지우면 됩니다(이슈에서는 그림이 깨집니다).

## 자주 생기는 문제

**화면이 안 뜨고 "프론트 개발 서버가 꺼져 있습니다" 가 나옵니다**
프론트 레포에서 `pnpm dev` 를 먼저 실행하세요. 기획 도구는 그 앞에 서는 창구일 뿐입니다.

**보고 싶은 버튼·화면이 없습니다**
기획 도구는 *데이터*를 가짜로 만들지 *화면*을 만들지 않습니다.
그 기능이 든 **브랜치로 프론트 서버를 띄워야** 합니다. 워크트리마다 `pnpm install` 이 따로 필요합니다.

**패널 항목에 "화면에 없음" 이 뜹니다 (요소를 못 찾음)**
화면이 바뀌어 기획안 항목과 안 맞는 상태입니다. `npm run check -- "메뉴 >"` 로 목록을 뽑으면 `check-report.json` 에 남습니다.
"못 찾음"·"여러 개" 요소마다 그 스펙의 `locator` 를 고칩니다. `role` + `name`(화면에 보이는 글자)으로 먼저 찾고,
같은 글자가 여러 곳이면 `within` 으로 범위를 좁히고, 그래도 안 되면 `css` 를 씁니다.
`specs/generated/` 안 파일을 고쳤다면 `specs/` 바로 아래로 옮겨야 다음 `npm run gen` 에 덮어써지지 않습니다. 고친 뒤 같은 명령으로 다시 점검합니다.

**코멘트 칸에 "깃랩 코멘트가 꺼져 있습니다" 가 뜹니다**
`.env` 의 `GITLAB_TOKEN` / `GITLAB_PROJECT_ID` 를 확인하세요. `npm run setup` 이 무엇이 빈지 알려줍니다.
깃허브로 쓰려면 `COMMENT_PROVIDER=github` 와 `GITHUB_TOKEN` / `GITHUB_REPO` 가 있어야 합니다. 같은 안내가 "깃허브 코멘트가 꺼져 있습니다" 로 뜹니다.

**코멘트 작성자가 내가 아닙니다**
사용자 환경변수의 다른 토큰이 쓰인 경우입니다. `.env` 의 `GITLAB_TOKEN` 을 본인 것으로 채우고
기획 도구를 다시 실행하세요. 깃허브는 `GITHUB_TOKEN` 입니다.

**목업이 안 먹습니다**
`.env` 의 `MOCK_MODE` 가 `off` 인지 보세요. `partial` 이어야 `mocks/routes.yaml` 에 적힌 것만 가짜로 답합니다.

## 폴더

| | |
|---|---|
| `proxy/` | 중간 창구 서버 |
| `overlay/` | 화면에 얹히는 스크립트 (`locator.js` = 요소 찾는 규칙, 점검 스크립트도 이 파일을 씁니다) |
| `scripts/` | 점검·생성·보관 명령 |
| `example/` | 프로젝트 폴더 예시 |

프로젝트 폴더(`PROJECT_DIR`) 안:

| | |
|---|---|
| `specs/` | develop 기획안의 화면별 요소 정의. `generated/` 는 `npm run gen` 이 덮어씁니다. 기획 건 화면정의서는 여기 말고 각 데모 갈래의 `docs/화면정의서/` |
| `mocks/` | 가짜 응답 (`routes.yaml` 이 규칙). `recorded/` 는 받아 둔 응답이라 커밋하지 않습니다 |
| `snapshots/` | 보관된 기획안 버전 |
| `plans.yaml` | 기획 건 목록 |

새 프로젝트에 붙일 때는 `example/` 을 그 프로젝트의 기획 문서 저장소에 복사하고 `PROJECT_DIR` 을 거기로 돌립니다.
프론트 레포에는 두지 않습니다. 도구는 이 폴더를 읽기만 하기 때문입니다.
그 저장소 `.gitignore` 에 `<프로젝트 폴더>/mocks/recorded/` 를 넣어 두세요. 토큰이 든 `.env` 는 도구 쪽에만 둡니다.
`plans.yaml` 의 `repo`·`decisions` 는 절대 경로로 적습니다. 상대 경로는 `plans.yaml` 이 아니라 도구 폴더 기준으로 풀립니다.
