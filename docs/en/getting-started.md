# Getting started

This page takes you from a fresh clone to a spec panel on a running page, using the bundled example project. It needs no GitLab account and no real front-end project.

## 1. Install

You need Node.js 22 or later.

```bash
git clone https://github.com/kodayoung/live-spec.git
cd live-spec
npm install
npm run setup
```

`npm run setup` does not fix anything. It creates `.env` from `.env.example` if it is missing, then prints what is missing and why.
With the defaults you will see one red `✗` about `KB_DIR` (no knowledge base and no saved snapshots) and a few yellow `▲` warnings. You can ignore them for this walkthrough: the example specs carry their descriptions directly, so the panel works without a knowledge base. Yellow items never block startup; see [Setup](setup.md) for what each one enables.

## 2. Give live-spec something to sit in front of

live-spec is a proxy. It needs a front-end dev server to proxy to, at `FRONT_URL` (default `http://localhost:3000`).

If you have a front-end project, start it as usual (for example `pnpm dev`) and skip to step 3.

If you only want to try the tool, save this as `front.mjs` anywhere and run `node front.mjs`. It serves a minimal login page that matches the example specs in `example/specs/login.yaml`:

```js
import http from 'node:http'

http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>Login</title></head>
<body style="font-family:sans-serif"><main style="padding:40px"><h1>로그인</h1>
<label>아이디 <input placeholder="아이디"></label><br><br>
<label>비밀번호 <input type="password" placeholder="비밀번호"></label><br><br>
<button>로그인</button></main></body></html>`)
  })
  .listen(3000)
```

(The labels `아이디`, `비밀번호`, and `로그인` are "ID", "password", and "log in". The example specs find elements by these exact visible texts.)

## 3. Start live-spec

```bash
npm run dev
```

The console prints the address it proxies to, the project folder in use, and which optional features are on. Comments report as off until you configure GitLab.

## 4. Open the page

Open **`http://localhost:4000`** and go to `/login`. Use the app exactly as you normally would; live-spec adds two buttons at the bottom right:

| Button (Korean) | Meaning |
|---|---|
| **코멘트 달기** | Comment mode: click an element or drag a region to leave a comment |
| **화면정의서 보기** | Open the spec panel |

Open the panel. It lists the items defined in `example/specs/login.yaml` for this route. Click an item and the matching element on the page gets a green outline; click an element while the panel is open and the panel scrolls to its item.

For everything the panel and comment mode can do, see [Usage](usage.md). The Korean labels are explained in the [glossary](glossary.md).

## 5. Make it your own

1. Copy `example/` into the planning-docs repository of your project (or any folder outside the front-end repository).
2. Point `PROJECT_DIR` in `.env` at it, and `FRONT_URL` at your dev server.
3. Edit `specs/*.yaml` for your screens (the comments at the top of `example/specs/login.yaml` explain every field) and `mocks/routes.yaml` for the APIs you want to fake.
4. Add GitLab credentials if you want comments: see [Setup](setup.md#4-create-a-gitlab-token-only-if-you-use-comments).

Changes to specs and mock rules are picked up on save; there is no need to restart.
