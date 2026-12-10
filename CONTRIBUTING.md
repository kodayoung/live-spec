# 기여 안내 · Contributing

[English](#english) | **한국어**

## 한국어

이슈와 풀 리퀘스트를 환영합니다.

### 시작하기 전에

- 버그 제보와 작은 수정은 바로 풀 리퀘스트를 보내도 됩니다.
- 기능 추가나 구조 변경처럼 큰 작업은 먼저 이슈로 방향을 논의해 주세요.

### 개발 환경

Node.js 22 이상이 필요합니다.

```bash
npm install
npm run setup   # .env 생성과 환경 점검
npm run dev     # http://localhost:4000
```

프론트엔드 서버가 없어도 `.env` 의 `FRONT_URL` 이 응답하는 아무 개발 서버를 가리키면 확인할 수 있고, 기본 `PROJECT_DIR=example` 이 로그인 화면 예시를 제공합니다.

### 제출 전 확인

- `npm run check:comments` 를 실행합니다. `proxy/gitlab.js` 와 `overlay/gitlab-browser.js` 의 "여기부터 … 여기까지" 블록은 글자 하나까지 같아야 하며, 이 명령이 확인합니다. 한쪽을 고치면 다른 쪽도 같이 고칩니다.
- 화면에 영향을 주는 변경은 `npm run dev` 로 실제 화면에서 동작을 확인합니다.
- 토큰이나 `.env` 는 커밋하지 않습니다 (`.env` 는 `.gitignore` 에 포함되어 있습니다).

### 코드 스타일

기존 파일의 방식을 따릅니다. 소스의 주석과 문서는 한국어로 작성되어 있으며, 영문 문서는 `docs/en/` 에 있습니다. 새 의존성은 꼭 필요한 경우에만 추가합니다.

## English

Issues and pull requests are welcome.

### Before you start

- Bug reports and small fixes can go straight to a pull request.
- For larger work such as new features or structural changes, please open an issue first to discuss the direction.

### Development setup

Requires Node.js 22 or later.

```bash
npm install
npm run setup   # creates .env and checks your environment
npm run dev     # http://localhost:4000
```

You do not need a real front-end project to try changes: point `FRONT_URL` in `.env` at any dev server that responds, and the default `PROJECT_DIR=example` provides a sample login screen.

### Before submitting

- Run `npm run check:comments`. The block between the "여기부터 … 여기까지" markers in `proxy/gitlab.js` and `overlay/gitlab-browser.js` must be identical character for character, and this command verifies it. If you change one, change the other.
- For changes that affect the UI, try them in the browser through `npm run dev`.
- Never commit tokens or `.env` (`.env` is already in `.gitignore`).

### Code style

Follow the surrounding code. Source comments and the primary docs are written in Korean; English documentation lives in `docs/en/`. Add a new dependency only when it is really needed.
